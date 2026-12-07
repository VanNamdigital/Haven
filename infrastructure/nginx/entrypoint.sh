#!/bin/sh
set -eu

cat > /usr/share/nginx/html/config.js <<EOF
window.__DMS_CONFIG__ = (function() {
  return {
    API_BASE_URL: "${API_BASE_URL:-http://localhost:3000}",
    KEYCLOAK_URL: "${KEYCLOAK_URL:-http://localhost:8080}",
    KEYCLOAK_REALM: "${KEYCLOAK_REALM:-dms}",
    KEYCLOAK_CLIENT_ID: "${KEYCLOAK_CLIENT_ID:-dms-web}"
  };
})();
EOF

exec nginx -g 'daemon off;'
