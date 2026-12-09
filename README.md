# nsb-dev-toolkit

Never Stop Building's development toolkit: a local Claude Code marketplace `nsb` holding one plugin, `devkit` (Node scripts, hooks and skills), in `plugins/devkit`.

## Test

    npm test

## Check the plugin

    claude plugin validate "C:/Software Development/nsb-dev-toolkit/plugins/devkit"

Checked with Claude Code 2.1.92: validation passed, with one warning that `plugin.json` has no author.

## To install (not yet run)

    claude plugin marketplace add "C:/Software Development/nsb-dev-toolkit"
    claude plugin install devkit@nsb

Then `claude plugin list` should show `devkit@nsb`.
