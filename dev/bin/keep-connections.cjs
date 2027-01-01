// Loaded into the local backend's API before its own code (dev/docker-compose.local.yml).
//
// Node closes a connection that was idle for about six seconds. The router in front of the API
// keeps its connections for longer, so now and then it sent a request on one the API was just
// closing, and the app got "Connection reset by peer". With no limit here the router is the one
// that closes them.
const http = require('node:http');

const { listen } = http.Server.prototype;
http.Server.prototype.listen = function listenWithoutIdleLimit(...args) {
  this.keepAliveTimeout = 0;
  return listen.apply(this, args);
};
