// Stand-in for antd/lib/notification. Records calls in Notification.calls.
const calls = [];
const make = (type) => (args) => { calls.push({ type, ...(args || {}) }); };
const Notification = {
    calls,
    success: make("success"),
    error: make("error"),
    info: make("info"),
    warning: make("warning"),
    warn: make("warning"),
    open: make("open"),
    destroy: () => {},
    reset() { calls.length = 0; },
};
export default Notification;
