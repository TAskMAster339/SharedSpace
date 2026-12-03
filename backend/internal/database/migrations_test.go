package database

import (
	"context"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestConcurrentMigrationsCreateExtension(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_URL to run PostgreSQL integration tests")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	admin, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close(context.Background())
	databaseName := "migration_test_" + uuid.NewString()[:8]
	quotedDatabase := pgx.Identifier{databaseName}.Sanitize()
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+quotedDatabase); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if _, err := admin.Exec(context.Background(), "DROP DATABASE "+quotedDatabase+" WITH (FORCE)"); err != nil {
			t.Error(err)
		}
	}()

	config, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	config.ConnConfig.Database = databaseName
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if _, err := pool.Exec(ctx, "CREATE EXTENSION pgcrypto WITH SCHEMA public"); err != nil {
		t.Fatal(err)
	}

	const workers = 8
	var wg sync.WaitGroup
	failures := make(chan error, workers)
	start := make(chan struct{})
	for worker := 0; worker < workers; worker++ {
		schema := "migration_" + uuid.NewString()[:8]
		if _, err := pool.Exec(ctx, "CREATE SCHEMA "+pgx.Identifier{schema}.Sanitize()); err != nil {
			t.Fatal(err)
		}
		workerConfig := config.Copy()
		workerConfig.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
		workerPool, err := pgxpool.NewWithConfig(ctx, workerConfig)
		if err != nil {
			t.Fatal(err)
		}
		defer workerPool.Close()
		wg.Go(func() {
			<-start
			if err := Migrate(ctx, workerPool, "migrations"); err != nil {
				failures <- err
				return
			}
			failures <- Migrate(ctx, workerPool, "migrations")
		})
	}
	close(start)
	wg.Wait()
	close(failures)
	for err := range failures {
		if err != nil {
			t.Error(err)
		}
	}
	var extensionSchema string
	if err := pool.QueryRow(ctx, `SELECT n.nspname FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='pg_trgm'`).Scan(&extensionSchema); err != nil {
		t.Fatal(err)
	}
	if extensionSchema != "public" {
		t.Fatalf("pg_trgm schema = %q, want public", extensionSchema)
	}
}
