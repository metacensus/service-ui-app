# Reviewer Workspace Feature

Topic-scoped Comparanda extraction review lives here. The run is the one the `run` search param names, else the topic's newest sealed run (`useSelectedRun` in `features/extraction`). The Data page reads it from the API through `data/api.ts`. A review decision is a member's judgment on the run's review item, read and written through `@/features/extraction`; comments stay in this browser through `data/persistence.ts`.

The presentation sequence is Schema, Data, then Review.

The run's data is confidential: never import an export, or commit one or its PDFs, to the UI repository.
