#!/usr/bin/perl
# Runs one version of the job search app on this Mac.
#
# It needs nothing installed: Perl and curl come with macOS. It answers only
# this computer, saves only in the JobSearchAgent folder inside your home
# folder, and runs until its window is closed.
#
# windows/server.ps1 does the same job on Windows. Change both together.
use strict;
use warnings;
use Cwd qw(abs_path);
use Encode ();
use Fcntl qw(:flock);
use File::Basename qw(dirname);
use File::Path qw(make_path);
use File::Temp ();
use Getopt::Long;
use IO::Select;
use IO::Socket::INET;
use JSON::PP ();
use POSIX qw(:sys_wait_h);
use Socket qw(getaddrinfo getnameinfo NI_NUMERICHOST NIx_NOSERV SOCK_STREAM inet_pton AF_INET AF_INET6);
use Time::HiRes ();

my $self = abs_path($0);
if (@ARGV == 2 && $ARGV[0] eq '--lookup') { print "$_\n" for find_ips($ARGV[1]); exit 0 }
my ($app, $port, $data, $no_browser) = ('', 8755, "$ENV{HOME}/JobSearchAgent", 0);
GetOptions('app=s' => \$app, 'port=i' => \$port, 'data=s' => \$data, 'no-browser' => \$no_browser) or exit 2;
die "Choose --app no-ai or --app any-llm\n" unless $app =~ /^(?:no-ai|any-llm)$/;
my $root    = dirname(dirname($self));
my $address = "http://localhost:$port/";
$| = 1;
umask 077;
# A browser that leaves early must not stop the app. This comes before the check below, because macOS can
# report a connection to an empty port as made, and writing to it would then end the program.
$SIG{PIPE} = 'IGNORE';

sub open_app { system('open', $address) unless $no_browser }

# If the app is already running, show it instead of starting a second copy.
if (my $s = IO::Socket::INET->new(PeerAddr => '127.0.0.1', PeerPort => $port, Timeout => 2)) {
    print $s "GET /ping HTTP/1.1\r\nHost: localhost:$port\r\nConnection: close\r\n\r\n";
    my $reply = '';
    eval { local $SIG{ALRM} = sub { die }; alarm 3; local $/; $reply = <$s> // ''; alarm 0 };
    alarm 0;
    close $s;
    if ($reply =~ /job-search-agent (\S+)/) {
        if ($1 eq $app) { open_app(); print "The app was already running, so it was opened in your browser. You can close this window.\n"; exit 0 }
        print "The other version of the job search app is running. Close its window first, then start this one.\n";
        exit 1;
    }
}

make_path("$data/jobs");
my $token = do { open my $r, '<:raw', '/dev/urandom' or die "No random numbers: $!"; read($r, my $b, 32) == 32 or die 'No random numbers'; unpack 'H*', $b };
my $listener = IO::Socket::INET->new(LocalAddr => '127.0.0.1', LocalPort => $port, Listen => 64, ReuseAddr => 1)
  or do { print "Port $port is in use by another program, so the app could not start. $!\n"; exit 1 };

my $JSON = JSON::PP->new->utf8->canonical;
my ($sock, $req, $begun);    # the connection being answered, in its own process

# ---------- answering ----------
my %REASON = (200 => 'OK', 302 => 'Found', 400 => 'Bad Request', 403 => 'Forbidden', 404 => 'Not Found', 405 => 'Method Not Allowed', 409 => 'Conflict', 413 => 'Too Large', 500 => 'Error', 502 => 'Bad Gateway');
my $CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";

sub put {    # write everything, or stop if the browser has gone
    my $bytes = shift;
    while (length $bytes) { my $n = syswrite $sock, $bytes; if (!defined $n) { next if $!{EINTR}; return 0 } substr($bytes, 0, $n) = '' }
    return 1;
}
sub head {
    my ($code, $type, @more) = @_;
    $begun = 1;
    put(join "\r\n", "HTTP/1.1 $code " . ($REASON{$code} || 'Answer'), "Content-Type: $type", 'Cache-Control: no-store', 'X-Content-Type-Options: nosniff', 'Referrer-Policy: no-referrer', "Content-Security-Policy: $CSP", 'Connection: close', @more, '', '');
}
sub answer { my ($code, $type, $bytes, @more) = @_; head($code, $type, 'Content-Length: ' . length($bytes), @more) && put($bytes) }
sub answer_json { my ($code, $value) = @_; answer($code, 'application/json; charset=utf-8', $JSON->encode($value)) }
sub problem { my ($code, $message) = @_; answer_json($code, { error => $message }) }

sub slurp { my $path = shift; open my $f, '<:raw', $path or die "Couldn't read a saved file: $!\n"; local $/; my $t = <$f>; close $f; $t // '' }

# ---------- saved files ----------
sub data_path { my $name = shift // ''; $name =~ m{\A(?:profile|search|jobs/[A-Za-z0-9_-]{1,80})\z} or die "bad name\n"; "$data/$name.json" }
# Every save makes a new file, so its number and time tell versions apart
sub version { my @s = Time::HiRes::stat(shift); @s ? sprintf('%.6f-%d-%d', $s[9], $s[7], $s[1]) : 'new' }
# Write beside the old file, then swap, so a crash never leaves half a file. With $expected, it stops
# if the file is no longer that version, checking at the last moment before the swap.
sub write_whole {
    my ($path, $bytes, $expected) = @_;
    my $tmp = "$path.tmp";
    open my $f, '>:raw', $tmp or die "Couldn't save: $!\n";
    (print $f $bytes) && close($f) or do { my $why = $!; unlink $tmp; die "Couldn't save: $why\n" };
    my $version = version($tmp);
    if (defined $expected && version($path) ne $expected) { unlink $tmp; return '' }
    rename $tmp, $path or die "Couldn't save: $!\n";
    return $version;
}
sub locked { my $work = shift; open my $l, '>', "$data/.lock" or die "Couldn't save: $!\n"; flock $l, LOCK_EX or die "Couldn't save: $!\n"; $work->() }

sub files {
    if ($req->{path} eq '/api/files') {
        my @names = grep { -e "$data/$_.json" } 'profile', 'search';
        opendir my $d, "$data/jobs" or die "The JobSearchAgent folder couldn't be read: $!\n";
        push @names, map { /\A([A-Za-z0-9_-]{1,80})\.json\z/ ? "jobs/$1" : () } sort readdir $d;
        return answer_json(200, { files => \@names });
    }
    my ($name) = $req->{query} =~ /(?:^|&)name=([^&]*)/;
    $name = '' unless defined $name;
    $name =~ s/%([0-9A-Fa-f]{2})/chr hex $1/ge;
    my $path = data_path($name);
    if ($req->{method} eq 'GET') {
        return problem(404, 'missing') unless -e $path;
        my $v = version($path);
        return answer(200, 'application/json; charset=utf-8', slurp($path), "X-Version: $v");
    }
    return problem(405, 'method') unless $req->{method} =~ /^(?:PUT|DELETE)$/;
    my $was = $req->{h}{'x-version'} // '';
    locked(sub {
        # Never replace a file that changed since the page read it
        return problem(409, 'changed') if version($path) ne $was;
        if ($req->{method} eq 'DELETE') { unlink $path or die "Couldn't delete: $!\n"; return answer_json(200, { version => 'new' }) }
        my $v = write_whole($path, $req->{body}, $was);
        return $v ? answer_json(200, { version => $v }) : problem(409, 'changed');
    });
}

# ---------- addresses ----------
sub private_ip {
    my $ip = shift;
    $ip =~ s/%.*//;
    if ($ip !~ /:/) {
        my @b = unpack 'C4', inet_pton(AF_INET, $ip) // return 1;
        return $b[0] == 0 || $b[0] == 10 || $b[0] == 127 || $b[0] >= 224 || ($b[0] == 172 && $b[1] >= 16 && $b[1] <= 31)
          || ($b[0] == 192 && $b[1] == 168) || ($b[0] == 169 && $b[1] == 254) || ($b[0] == 100 && $b[1] >= 64 && $b[1] <= 127);
    }
    my $raw = inet_pton(AF_INET6, $ip) // return 1;
    return private_ip(join '.', unpack 'C4', substr $raw, 12) if substr($raw, 0, 12) eq "\0" x 10 . "\xff\xff";
    my @b = unpack 'C2', $raw;
    # Only 2000::/3 is public internet, and 2002::/16 can wrap a private IPv4 address
    return ($b[0] & 0xE0) != 0x20 || ($b[0] == 0x20 && $b[1] == 0x02);
}
# macOS ends a forked program that looks names up itself, so a fresh one does it
sub lookup {
    my $host = shift;
    open my $p, '-|', $^X, $self, '--lookup', $host or die "Couldn't look up $host: $!\n";
    chomp(my @ips = <$p>);
    close $p;
    return @ips;
}
sub find_ips {
    my $host = shift;
    $host =~ s/^\[(.*)\]$/$1/;
    my ($err, @found) = getaddrinfo($host, '', { socktype => SOCK_STREAM });
    return if $err;
    my %seen;
    return grep { defined && !$seen{$_}++ } map { (getnameinfo($_->{addr}, NI_NUMERICHOST, NIx_NOSERV))[1] } @found;
}
# scheme, host and port of an address, or nothing if it isn't a plain http(s) one
sub split_url {
    my $url = shift // '';
    return unless $url =~ m{\A(https?)://(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9._-]+)(?::(\d{1,5}))?(?=[/?#]|\z)[\x21-\x7e]*\z}i;
    my ($scheme, $host, $p) = (lc $1, lc $2, $3);
    return ($scheme, $host, $p || ($scheme eq 'https' ? 443 : 80));
}
# curl does the internet work. -q skips the person's own curl settings.
my @CURL = ('curl', '-q', '-sS', '-g');

# ---------- reading job boards and postings ----------
sub fetch_page {
    my $ask = $JSON->decode($req->{body});
    my $url = $ask->{url} // '';
    my $question = $ask->{body} // '';
    # Only Remote Rocketship's connection for apps takes a question. Everything else is just read.
    return problem(400, 'That site cannot be asked questions.') if length $question && $url ne 'https://www.remoterocketship.com/api/openclaw/mcp/';
    $url = Encode::encode('UTF-8', $url);
    $url =~ s/([^\x21-\x7e])/sprintf '%%%02X', ord $1/ge;
    my $dir = File::Temp->newdir;
    if (length $question) { open my $q, '>:raw', "$dir/question" or die "Couldn't write a temporary file\n"; print $q Encode::encode('UTF-8', $question); close $q }
    for (1 .. 6) {
        my ($scheme, $host, $p) = split_url($url);
        return problem(400, 'Only https links can be read.') unless $scheme && $scheme eq 'https' && $p == 443;
        my @ips = lookup($host) or die "Couldn't find $host\n";
        return problem(400, 'That link points inside your own network, so it was not read.') if grep { private_ip($_) } @ips;
        (my $plain = $url) =~ s/#.*//;
        # --resolve holds curl to the addresses that were just checked
        my @cmd = (@CURL, '--proto', '=https', '--compressed', '--max-time', 25, '--max-filesize', 25 * 1024 * 1024,
            ($host =~ /^\[/ ? () : ('--resolve', "$host:443:" . join ',', map { /:/ ? "[$_]" : $_ } @ips)),
            '-A', 'Mozilla/5.0 (compatible; job-search-agent)',
            (length $question ? ('-H', 'Content-Type: application/json', '-H', 'Accept: application/json, text/event-stream', '--data-binary', "\@$dir/question")
                : ('-H', 'Accept: text/html,application/json,application/xml;q=0.9,*/*;q=0.8')),
            '-D', "$dir/head", '-o', "$dir/body", '--stderr', "$dir/err", '--url', $plain);
        unlink "$dir/head", "$dir/body";
        my $failed = system(@cmd) >> 8;
        return problem(413, 'That page is too large to read.') if $failed == 63 || (-s "$dir/body" || 0) > 25 * 1024 * 1024;
        if ($failed) { my $why = -e "$dir/err" ? slurp("$dir/err") : ''; $why =~ s/\s+/ /g; die(($why || "curl stopped with code $failed") . "\n") }
        my $last = (grep { /\S/ } split /\r?\n\r?\n/, slurp("$dir/head"))[-1] // '';
        my ($code) = $last =~ m{\AHTTP/\S+\s+(\d{3})};
        $code ||= 502;
        my ($next) = $last =~ /^location:\s*(\S+)/im;
        if ($code >= 300 && $code < 400 && defined $next && !length $question) {
            my ($base) = $plain =~ m{\A(https://[^/?]+)}i;
            if ($next =~ m{\A//}) { $next = "https:$next" }
            elsif ($next =~ m{\A/}) { $next = $base . $next }
            elsif ($next !~ m{\A[A-Za-z][A-Za-z0-9+.-]*:}) { my ($folder) = $plain =~ m{\A(https://[^?]*/)[^/?]*}i; $folder = "$base/" if !defined $folder || length($folder) <= length $base; $next = $folder . $next }
            $url = $next;
            next;
        }
        my ($charset) = $last =~ /^content-type:[^\r\n]*charset="?([\w-]+)/im;
        my $enc = ($charset && Encode::find_encoding($charset)) || Encode::find_encoding('UTF-8');
        my $text = Encode::encode('UTF-8', $enc->decode(-e "$dir/body" ? slurp("$dir/body") : ''));
        return answer(200, 'text/plain; charset=utf-8', $text, "X-Status: $code", "X-Url: $plain");
    }
    problem(400, 'That link redirects too many times.');
}

# ---------- the AI model (any-llm only) ----------
# The key itself is in the Mac's keychain. The settings file only says that there is one.
my @ITEM = ('-a', 'any-llm', '-s', 'JobSearchAgent');
sub saved_key { open my $k, '-|', 'security', 'find-generic-password', @ITEM, '-w' or return ''; my $key = <$k> // ''; close $k; chomp $key; $key }
sub save_key {
    my $key = shift;
    # Sent through a pipe, so it never shows in the list of running programs
    open my $s, '|-', 'security -i >/dev/null 2>&1' or die "The keychain couldn't be opened.\n";
    print $s "add-generic-password -U @ITEM -w \"$key\"\n";
    close $s;
    saved_key() eq $key or die "The key couldn't be saved in your keychain.\n";
}
sub forget_key { open my $s, '|-', 'security -i >/dev/null 2>&1' or return; print $s "delete-generic-password @ITEM\n"; close $s }
sub llm {
    my $c = -e "$data/any-llm.json" ? $JSON->decode(slurp("$data/any-llm.json")) : {};
    # A key saved by the Windows version can only be read there
    $c->{key} = '' unless ($c->{key} // '') eq 'keychain';
    $c->{$_} //= '' for qw(provider kind url model);
    return $c;
}
sub show_llm { my $c = shift; answer_json(200, { (map { $_ => $c->{$_} } qw(provider kind url model)), hasKey => $c->{key} ? JSON::PP::true : JSON::PP::false }) }
sub save_llm {
    my ($new, $old) = ($JSON->decode($req->{body}), llm());
    my $kind = $new->{kind} // '';
    (my $url = $new->{url} // '') =~ s{/+\z}{};
    (my $typed = $new->{key} // '') =~ s/\A\s+|\s+\z//g;
    my $key = '';
    return problem(400, 'Choose a provider.') unless $kind =~ /\A(?:openai|ollama|paste)\z/;
    if ($kind ne 'paste') {
        my ($scheme, $host, $p) = split_url($url);
        return problem(400, 'That address is not valid.') unless $scheme;
        if ($scheme eq 'http') {
            my @ips = lookup($host) or return problem(400, 'That address could not be found.');
            return problem(400, 'Use an https address for a model on the internet, so your text is encrypted on the way.') if grep { !private_ip($_) } @ips;
        }
        return problem(400, 'That key has characters a key can\'t have. Copy it again.') if $typed =~ /[^\x21-\x7e]|["\\]/;
        # A saved key only ever goes to the address it was entered for
        my @was = split_url($old->{url});
        if ($typed ne '') { $key = 'keychain' }
        elsif ($old->{key} && @was && "@was" eq "$scheme $host $p" && !$new->{forgetKey}) { $key = 'keychain' }
    }
    (my $model = $new->{model} // '') =~ s/\A\s+|\s+\z//g;
    my $c = { provider => $new->{provider} // '', kind => $kind, url => $url, model => $model, key => $key };
    locked(sub {
        # The old address and a new key must never meet, even if this stops halfway
        write_whole("$data/any-llm.json", $JSON->encode({ %$c, key => '' }));
        if ($typed ne '' && $key) { save_key($typed) } elsif (!$key && $old->{key}) { forget_key() }
        write_whole("$data/any-llm.json", $JSON->encode($c));
    });
    show_llm($c);
}
sub ask_llm {
    my $what = shift;
    my $c = llm();
    my ($scheme, $host) = split_url($c->{url}) or return problem(400, 'Choose a model first.');
    my $dir = File::Temp->newdir;
    my @cmd = (@CURL, '-N', '-i', '--suppress-connect-headers', '--proto', '=http,https', '--max-time', 900, '--stderr', "$dir/err", '-H', 'Expect:');
    push @cmd, '--noproxy', '*' if $host =~ /\A(?:localhost|127\.[\d.]+|\[::1\])\z/;
    if ($req->{method} eq 'POST') {
        open my $f, '>:raw', "$dir/body" or die "Couldn't send: $!\n";
        print $f $req->{body}; close $f or die "Couldn't send: $!\n";
        push @cmd, '-H', 'Content-Type: application/json', '--data-binary', "\@$dir/body";
    }
    if ($c->{key} && (my $key = saved_key())) {
        # In a private file, so it never shows in the list of running programs
        open my $f, '>:raw', "$dir/key" or die "Couldn't send: $!\n";
        print $f "header = \"Authorization: Bearer $key\"\n";
        print $f "header = \"x-api-key: $key\"\nheader = \"anthropic-version: 2023-06-01\"\n" if $host eq 'api.anthropic.com';
        close $f or die "Couldn't send: $!\n";
        push @cmd, '-K', "$dir/key";
    }
    my $pid = open my $curl, '-|', @cmd, '--url', $c->{url} . $what or die "curl couldn't start: $!\n";
    binmode $curl;
    my ($got, $code, $stopped) = ('', 0, 0);
    my $wait = IO::Select->new($curl, $sock);
    READ: while (1) {
        for my $h ($wait->can_read) {
            my $n = sysread $h, my $chunk, 16384;
            next if !defined $n && $!{EINTR};
            # The person pressed Stop or closed the page
            if ($h == $sock) { if (!$n) { $stopped = 1; last READ } next }
            last READ unless $n;
            if ($code) { put(sprintf("%x\r\n", length $chunk) . $chunk . "\r\n") or do { $stopped = 1; last READ }; next }
            $got .= $chunk;
            while (!$code && $got =~ s/\AHTTP\/\S+\s+(\d{3}).*?\r?\n\r?\n//s) {
                next if $1 < 200;
                # A redirect is refused, so it can't carry the key elsewhere
                if ($1 < 400 && $1 >= 300) { kill TERM => $pid; close $curl; return problem(502, 'That address redirects somewhere else. Check it.') }
                $code = $1;
                head($code, 'text/plain; charset=utf-8', 'Transfer-Encoding: chunked');
                put(sprintf("%x\r\n", length $got) . $got . "\r\n") if length $got;
            }
        }
    }
    kill TERM => $pid if $stopped;
    close $curl;
    my $failed = $?;
    return if $stopped;
    if (!$code) { my $why = -e "$dir/err" ? slurp("$dir/err") : ''; $why =~ s/\s+/ /g; die(($why || 'No answer') . "\n") }
    # Without the closing mark, the page knows that the answer was cut off
    put("0\r\n\r\n") unless $failed;
}

# ---------- the page itself ----------
my %TYPE = (html => 'text/html; charset=utf-8', js => 'text/javascript; charset=utf-8', css => 'text/css; charset=utf-8');
sub page {
    my $path = shift;
    return answer(302, 'text/plain', '', "Location: /$app/") if $path eq '/';
    $path .= 'index.html' if $path =~ m{/\z};
    return problem(404, 'Not found') unless $path =~ m{\A/(?:$app|shared|shared/vendor)/[a-z][a-z.-]*\.(html|js|css)\z} && -f "$root$path";
    my ($ext, $bytes) = ($1, slurp("$root$path"));
    $bytes =~ s/\{\{TOKEN\}\}/$token/ if $ext eq 'html';
    answer(200, $TYPE{$ext}, $bytes);
}

# ---------- one request ----------
sub read_request {
    my $buf = '';
    while ($buf !~ /\r\n\r\n/) { my $n = sysread $sock, $buf, 65536, length $buf; next if !defined $n && $!{EINTR}; return unless $n; return if length $buf > 1_000_000 && $buf !~ /\r\n\r\n/ }
    my ($top, $rest) = split /\r\n\r\n/, $buf, 2;
    my ($first, @lines) = split /\r\n/, $top;
    my ($method, $target) = $first =~ m{\A([A-Z]+) (/\S*) HTTP/1\.[01]\z} or return;
    my %h; for (@lines) { $h{lc $1} = $2 if /\A([^:\s]+):\s*(.*?)\s*\z/ }
    my $size = $h{'content-length'} // 0;
    return if $size !~ /\A\d{1,8}\z/;
    while (length $rest < $size) { my $n = sysread $sock, $rest, $size - length $rest, length $rest; next if !defined $n && $!{EINTR}; return unless $n }
    my ($path, $query) = split /\?/, $target, 2;
    return { method => $method, path => $path, query => $query // '', h => \%h, body => $rest };
}
sub route {
    my ($path, $method) = @$req{qw(path method)};
    # Another website must not be able to reach this through a made-up host name
    return problem(403, 'Wrong address') if ($req->{h}{host} // '') ne "localhost:$port";
    return answer(200, 'text/plain', "job-search-agent $app") if $path eq '/ping';
    return page($path) unless $path =~ m{\A/api/};
    # Only the page itself knows the token, so other websites can't read or change saved data
    return problem(403, 'This page is out of date. Reload it.') if ($req->{h}{'x-token'} // '') ne $token;
    return files() if $path eq '/api/files' || $path eq '/api/file';
    return fetch_page() if $path eq '/api/fetch' && $method eq 'POST';
    if ($path eq '/api/folder') { system('open', $data); return answer_json(200, { ok => JSON::PP::true }) }
    return problem(404, 'Not found') if $app ne 'any-llm';
    return show_llm(llm()) if $path eq '/api/llm' && $method eq 'GET';
    return save_llm() if $path eq '/api/llm' && $method eq 'PUT';
    my $ollama = llm()->{kind} eq 'ollama';
    return ask_llm($ollama ? '/api/tags' : '/models') if $path eq '/api/llm/models' && $method eq 'GET';
    return ask_llm($ollama ? '/api/chat' : '/chat/completions') if $path eq '/api/llm/chat' && $method eq 'POST';
    problem(404, 'Not found');
}

print "\n  The job search app is running at $address\n  Your data is saved in $data\n\n  Keep this window open while you use the app. Close it to stop.\n\n";
open_app();
$SIG{CHLD} = sub { local ($!, $?); 1 while waitpid(-1, WNOHANG) > 0 };
# Each request runs in its own process, so saving still works during a long AI answer.
while (1) {
    my $next = $listener->accept or next;
    my $pid = fork;
    if (!defined $pid) { close $next; next }
    if ($pid) { close $next; next }
    $SIG{CHLD} = 'DEFAULT';
    close $listener;
    $sock = $next;
    # Browsers open spare connections, so don't wait on a silent one for ever
    $SIG{ALRM} = sub { POSIX::_exit(0) };
    alarm 60;
    $req = read_request();
    alarm 0;
    if ($req) {
        eval { route(); 1 } or do { my $why = $@; $why =~ s/ at \S+ line \d+\.?\s*\z//; $why =~ s/\s+\z//; problem(500, $why) unless $begun };
    }
    close $sock;
    exit 0;
}
