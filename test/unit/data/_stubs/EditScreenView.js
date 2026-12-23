// Stand-in for src/editor/EditScreenView (React UI). autoDialButton reads getEditScreenViewInstance().getCloneSystemSettingsData().
let instance = null;
export default class EditScreenView {
    static getEditScreenViewInstance() { return instance; }
    static __setInstance(o) { instance = o; }
}
