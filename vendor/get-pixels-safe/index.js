'use strict';

module.exports = function getPixels(_source, _type, callback) {
  const error = new Error('get-pixels is disabled in DMS because the legacy package depends on request.');

  if (typeof _type === 'function') {
    _type(error);
    return;
  }

  if (typeof callback === 'function') {
    callback(error);
    return;
  }

  throw error;
};
