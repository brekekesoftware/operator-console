// Stand-in for src/index.jsx (BrekekeOperatorConsole). Tests set the instance with setStaticInstance().
let instance = null;
export default class BrekekeOperatorConsole {
    static getStaticInstance() { return instance; }
    static setStaticInstance(o) { instance = o; }
}
