package migrations

import "embed"

// Files contains the versioned SQL migrations shipped with the API.
//
//go:embed *.sql
var Files embed.FS
