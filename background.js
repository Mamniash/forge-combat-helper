import OBR from './sdk.js';
import { openPanel, panelId } from './panel.js';

const toolId = 'local.forge-combat/tool';
OBR.onReady(async () => {
  let registered = false;
  async function setRole(role) {
    const gm = role === 'GM';
    if (registered === gm) return;
    registered = gm;
    if (!gm) {
      await Promise.all([OBR.popover.close(panelId), OBR.tool.remove(toolId)]);
      return;
    }
    await OBR.tool.create({
      id: toolId,
      icons: [{ icon: '/icon.svg', label: 'Спасы и урон', filter: { roles: ['GM'] } }],
      onClick: () => {
        openPanel(OBR).catch(error => OBR.notification.show(error.message, 'ERROR'));
        return false;
      },
    });
  }
  OBR.player.onChange(player => { void setRole(player.role).catch(console.warn); });
  await setRole(await OBR.player.getRole());
});
