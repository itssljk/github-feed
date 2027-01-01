# github-feed

Polls [itssljk](https://github.com/itssljk)'s **public** GitHub events every
10 minutes and posts new pushes, pull requests, issues, releases and stars
to a Discord channel via webhook.

Public events only, by design: private repositories never appear in this feed.
No token required. The Discord webhook URL lives in the
`DISCORD_WEBHOOK_URL` Actions secret.
