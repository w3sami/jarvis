export const environment = {
  production: true,
  apiUrl: '/api', // In production, we'll use relative path as it's served from the same domain
  wsUrl: 'ws://' + window.location.host + '/api', // Dynamic WebSocket URL based on host
};
