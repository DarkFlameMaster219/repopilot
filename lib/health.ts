export type HealthStatus = {
  status: 'ok';
  service: 'repopilot';
  timestamp: string;
};

export function getHealthStatus(): HealthStatus {
  return {
    status: 'ok',
    service: 'repopilot',
    timestamp: new Date().toISOString(),
  };
}
