# Automatic checks

These make sure the no-AI and any-model apps still start, save your work and keep your data private. GitHub runs them on a Windows machine and a Mac for every proposed change. You don't need them to use the apps.

* `server.test.mjs` checks the program that runs on your computer.
* `titles.test.mjs` checks which job titles count as the same job.
* `page.test.mjs` uses the apps in a real browser.
* `start.mjs` starts an app for the other two.

To run them yourself you need [Node.js](https://nodejs.org), and Playwright for the browser checks. From the project's main folder:

```
node --test tests/titles.test.mjs
node --test tests/server.test.mjs
node --test tests/page.test.mjs
```

See [what has and hasn't been tested](../README.md#what-has-been-tested).
