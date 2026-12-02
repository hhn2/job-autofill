// Clicking the toolbar icon opens the side panel. Nothing runs until you click Fill there.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
