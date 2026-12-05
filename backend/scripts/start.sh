#!/bin/bash
echo "Preparando base de datos..."
cd backend && node scripts/init-db.js
echo "Insertando datos semilla..."
cd backend && node scripts/seed.js
echo "Arrancando servidor..."
cd backend && npm run start