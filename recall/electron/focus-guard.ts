import type {BrowserWindow,Event,Input} from 'electron';

/** App-local focus boundary. Never hooks system shortcuts or blocks Windows. */
export class FocusGuard {
  active=false;
  allowsOtherApps=false;
  enter(win:BrowserWindow,allowOtherApps=false){
    this.active=true;
    this.allowsOtherApps=allowOtherApps;
    win.setMenuBarVisibility(false);win.setClosable(false);win.setMinimizable(allowOtherApps);win.setMaximizable(false);win.setResizable(false);
    win.setKiosk(!allowOtherApps);win.setFullScreen(!allowOtherApps);win.setAlwaysOnTop(!allowOtherApps,'screen-saver');
  }
  leave(win:BrowserWindow|null){
    this.active=false;
    this.allowsOtherApps=false;
    if(!win||win.isDestroyed())return;
    win.setKiosk(false);win.setAlwaysOnTop(false);win.setFullScreen(false);
    win.setClosable(true);win.setMinimizable(true);win.setMaximizable(true);win.setResizable(true);
  }
  preventClose(event:Pick<Event,'preventDefault'>,endingSystemSession=false):boolean {
    if(!this.active||endingSystemSession)return false;
    event.preventDefault();return true;
  }
  preventExitKey(event:Pick<Event,'preventDefault'>,input:Pick<Input,'key'|'alt'|'control'|'meta'>,endingSystemSession=false):boolean {
    if(!this.active||endingSystemSession)return false;
    if(input.meta)return false;
    const key=input.key.toLowerCase();
    const exits=!input.control&&!input.alt&&['f11','escape'].includes(key)||input.alt&&key==='f4'||input.control&&['w','q','r'].includes(key);
    if(exits)event.preventDefault();return exits;
  }
}
