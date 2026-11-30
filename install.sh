#!/usr/bin/env bash
set -e
npm install --omit=dev
npm install -g .
echo "Instalado. Rode 'nexo' de qualquer pasta."
