
import Keycloak from 'keycloak-js';

const keycloak = new Keycloak({
  url: 'https://auth.konf.sh',
  realm: 'cygma',
  clientId: 'glouton',
});

export default keycloak;
