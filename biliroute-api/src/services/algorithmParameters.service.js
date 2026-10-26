const AlgorithmParameters = require('../models/AlgorithmParameters');

/** The single parameters document, created with the paper's defaults on first use. */
async function getAlgorithmParameters() {
  let doc = await AlgorithmParameters.findOne({ key: 'default' });
  if (!doc) {
    try {
      doc = await AlgorithmParameters.create({ key: 'default' });
    } catch (err) {
      // Two first requests racing — the unique key makes one lose; read the winner's document.
      if (err && err.code === 11000) doc = await AlgorithmParameters.findOne({ key: 'default' });
      else throw err;
    }
  }
  return doc;
}

/** Access-mode speed (km/h) by the mode names the app uses. */
function speedFor(params, mode) {
  const s = params.speeds;
  switch (mode) {
    case 'walking': return s.walking;
    case 'sikad-sikad': return s.sikadSikad;
    case 'motorcycle': return s.motorcycle;
    default: return null;
  }
}

module.exports = { getAlgorithmParameters, speedFor };
