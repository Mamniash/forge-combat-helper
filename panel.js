export const panelId = 'local.forge-combat/panel';
const positionKey = panelId + '/position';
const width = 330;
const height = 510;

export function panelPosition(view, point) {
  const maxLeft = Math.max(0, view.width - width - 8);
  const maxTop = Math.max(0, view.height - height - 8);
  const left = Number.isFinite(point?.left) ? point.left : view.width - width - 92;
  const top = Number.isFinite(point?.top) ? point.top : 90;
  return {
    left: Math.max(0, Math.min(maxLeft, left)),
    top: Math.max(0, Math.min(maxTop, top)),
  };
}

export async function openPanel(obr, point) {
  if (await obr.player.getRole() !== 'GM') return;
  const [viewWidth, viewHeight] = await Promise.all([obr.viewport.getWidth(), obr.viewport.getHeight()]);
  const anchorPosition = panelPosition({ width: viewWidth, height: viewHeight }, point ?? readPosition());
  await obr.popover.open({
    id: panelId, url: '/index.html', width, height, anchorPosition,
    anchorReference: 'POSITION', anchorOrigin: { horizontal: 'LEFT', vertical: 'TOP' },
    transformOrigin: { horizontal: 'LEFT', vertical: 'TOP' }, disableClickAway: true,
  });
  try { localStorage.setItem(positionKey, JSON.stringify(anchorPosition)); } catch {}
}

function readPosition() {
  try { return JSON.parse(localStorage.getItem(positionKey)); } catch { return null; }
}

export function enableDragging(obr, header, persist, onError) {
  let drag;
  header.onpointerdown = event => {
    if (event.button !== 0 || event.target.closest('button')) return;
    const origin = readPosition();
    if (!origin) return;
    drag = { id: event.pointerId, x: event.screenX, y: event.screenY, origin };
    header.setPointerCapture(event.pointerId);
    header.classList.add('dragging');
    event.preventDefault();
  };
  function reset() {
    drag = undefined;
    header.classList.remove('dragging');
  }
  header.onlostpointercapture = reset;
  header.onpointercancel = reset;
  header.onpointerup = event => {
    if (!drag || drag.id !== event.pointerId) return;
    const { origin, x, y } = drag;
    reset();
    const dx = event.screenX - x;
    const dy = event.screenY - y;
    if (Math.hypot(dx, dy) < 4) return;
    persist();
    openPanel(obr, { left: origin.left + dx, top: origin.top + dy }).catch(onError);
  };
}
