const statusNode = document.getElementById('health-status');

async function checkHealth() {
  if (!statusNode) return;
  try {
    const res = await fetch('/api/health');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    statusNode.textContent = `Servei actiu (${data.mode})`;
  } catch {
    statusNode.textContent = 'Servei no disponible';
  }
}

void checkHealth();
