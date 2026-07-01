const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopPet', {
    getSettings: () => ipcRenderer.invoke('settings:get'),
    saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
    testReminder: (reminder) => ipcRenderer.invoke('reminders:test', reminder),
    testOpenAI: () => ipcRenderer.invoke('openai:test'),
    refreshOpenAIModels: () => ipcRenderer.invoke('openai:refresh-models'),
    getPets: () => ipcRenderer.invoke('pets:get'),
    addPetsFromImages: (options) => ipcRenderer.invoke('pets:add-from-images', options),
    addPetsFromPaths: (filePaths, options) => ipcRenderer.invoke('pets:add-from-paths', filePaths, options),
    updatePetSettings: (id, patch) => ipcRenderer.invoke('pets:update-settings', id, patch),
    regenerateAiPet: (id) => ipcRenderer.invoke('pets:regenerate-ai', id),
    regeneratePetAction: (id, actionKey) => ipcRenderer.invoke('pets:regenerate-action', id, actionKey),
    cropPetActionSheet: (id, cropOptions) => ipcRenderer.invoke('pets:crop-sheet', id, cropOptions),
    savePetAction: (id, actionKey) => ipcRenderer.invoke('pets:save-action', id, actionKey),
    removePet: (id) => ipcRenderer.invoke('pets:remove', id),
    clearPets: () => ipcRenderer.invoke('pets:clear'),
    showPets: () => ipcRenderer.invoke('pets-window:show'),
    hidePets: () => ipcRenderer.invoke('pets-window:hide'),
    setClickThrough: (enabled) => ipcRenderer.invoke('pets-window:set-click-through', enabled),
    setPetInteraction: (enabled) => ipcRenderer.invoke('pets-window:set-pet-interaction', enabled),
    getCursorPoint: () => ipcRenderer.invoke('system:get-cursor-point'),
    onPetsUpdated: (callback) => {
        const listener = (_event, pets) => callback(pets);
        ipcRenderer.on('pets:updated', listener);
        return () => ipcRenderer.removeListener('pets:updated', listener);
    },
    onSettingsUpdated: (callback) => {
        const listener = (_event, settings) => callback(settings);
        ipcRenderer.on('settings:updated', listener);
        return () => ipcRenderer.removeListener('settings:updated', listener);
    },
    onReminderShow: (callback) => {
        const listener = (_event, reminder) => callback(reminder);
        ipcRenderer.on('reminders:show', listener);
        return () => ipcRenderer.removeListener('reminders:show', listener);
    }
});
