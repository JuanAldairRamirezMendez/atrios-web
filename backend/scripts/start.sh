#!/bin/bash
# Las migraciones son obligatorias: si fallan, no arrancamos con un esquema inválido.
set -e

# Permite ejecutar el script desde la raíz del repo y que dotenv encuentre backend/.env
if [ -f backend/.env ]; then
  export DOTENV_CONFIG_PATH=backend/.env
fi

echo "Preparando base de datos y migraciones..."
node backend/scripts/init-db.js

# El seed es solo datos de demostración: si falla, avisamos pero arrancamos igual.
echo "Insertando datos semilla..."
if ! node backend/scripts/seed.js; then
  echo "AVISO: el seed falló; se continúa sin datos de demostración."
fi

echo "Arrancando servidor..."
exec node backend/src/server.js
