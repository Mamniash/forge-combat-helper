import OBR from './sdk.js';

function applyTheme(theme){
 const root=document.documentElement;
 root.dataset.theme=theme.mode.toLowerCase();
 root.style.colorScheme=theme.mode==='LIGHT'?'light':'dark';
 for(const [name,value] of Object.entries({
  '--paper':theme.background.paper,'--background':theme.background.default,
  '--text':theme.text.primary,'--muted':theme.text.secondary,
  '--accent':theme.primary.main,'--accent-text':theme.primary.contrastText,
 }))root.style.setProperty(name,value);
}

OBR.onReady(()=>{
 OBR.theme.getTheme().then(applyTheme).catch(console.warn);
 const off=OBR.theme.onChange(applyTheme);
 window.addEventListener('pagehide',off,{once:true});
});
