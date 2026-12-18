#!/bin/sh
# Runs once, when the database is still empty: one database and one user per service.
set -e
make() {
	psql -v ON_ERROR_STOP=1 -v name="$1" -v password="$2" --username postgres <<-'SQL'
		CREATE USER :"name" PASSWORD :'password';
		CREATE DATABASE :"name" OWNER :"name";
		REVOKE ALL ON DATABASE :"name" FROM PUBLIC;
	SQL
}
make ri "$RI_DB_PASSWORD"
make signer "$SIGNER_DB_PASSWORD"
make keycloak "$KEYCLOAK_DB_PASSWORD"
