#!/bin/bash
echo "Preparando base de datos..."
node backend/scripts/init-db.js
echo "Insertando datos semilla..."
node backend/scripts/seed.js
echo "Arrancando servidor..."
node backend/src/server.js