#!/bin/bash
set -e

# Permite ejecutar el script desde la raíz del repo y que dotenv encuentre backend/.env
if [ -f backend/.env ]; then
  export DOTENV_CONFIG_PATH=backend/.env
fi

echo "Preparando base de datos y migraciones..."
node backend/scripts/init-db.js
echo "Insertando datos semilla..."
node backend/scripts/seed.js
echo "Arrancando servidor..."
node backend/src/server.js
