# deadlock-item-data

Data page and item model for the Deadlock item suggester mod.
`site` is the published page.
`make retrain` downloads the last 30 days of matches, trains, and replaces the model when the new one matches more purchases.
It needs node 24, clang, and bend 2.0.41.
The `site` workflow runs it every day.
Match data comes from deadlock-api.com.
