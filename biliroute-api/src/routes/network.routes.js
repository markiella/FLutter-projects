const express = require('express');
const router = express.Router();
const network = require('../controllers/network.controller');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');

// The network as the app downloads it (public, versioned).
router.get('/', network.publicNetwork);

// Everything below changes or inspects the parts the route logic is built from: admin only.
router.use(protect, restrictTo('admin'));

router.get('/status', network.status);
router.get('/validate', network.validate);
router.post('/import', network.importKit);
router.get('/preview', network.preview);

router.get('/legs', network.listLegs);
router.post('/legs', network.createLeg);
router.get('/legs/:id', network.getLeg);
router.patch('/legs/:id', network.updateLeg);
router.delete('/legs/:id', network.deleteLeg);

router.get('/junctions', network.listJunctions);
router.post('/junctions', network.createJunction);
router.get('/junctions/:id', network.getJunction);
router.patch('/junctions/:id', network.updateJunction);
router.delete('/junctions/:id', network.deleteJunction);

module.exports = router;
