// Worker of the demo-import fixture: importScripts resolves against this file.
importScripts('/assets/js/wlib.js');
onmessage = e => postMessage(pong(e.data));
