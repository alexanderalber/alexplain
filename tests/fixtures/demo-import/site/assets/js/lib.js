// Classic script of the demo-import fixture. The address below is in a comment
// and must neither be rewritten nor reported: '/assets/js/nothere.js'.
window.WidgetLib = {
  ready: true,
  loadData: function () {
    return fetch('/assets/files/data.json').then(function (r) { return r.json(); });
  },
};
