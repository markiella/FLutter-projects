/**
 * Fare vocabulary shared by the FareRule model, the fare calculator and the admin "Fares" page.
 * Mirrored in biliroute-admin-web/src/constants/fares.ts — keep both in sync.
 */

/** Modes a fare can be set for (the admin dropdown). Walking never has a fare. */
const FARE_MODES = ['Bus', 'Van', 'Multicab', 'Jeepney', 'Tricycle', 'Habal-habal', 'Boat', 'Boat Charter', 'Ferry'];

/** With no FareRule saying otherwise, these are negotiated with the driver (pakyaw / charter). */
const NEGOTIABLE_MODES = ['Tricycle', 'Habal-habal', 'Boat Charter'];

/**
 * A town name used as a stop ("Naval", "Kawayan") means the town's main terminal, and the other way round, so a
 * fare set between towns also covers rides between their main terminals. Towns without a main terminal (Almeria,
 * Maripipi) only match their own name.
 */
const TOWN_MAIN_TERMINAL = {
  naval: 'Bus/Van Terminal',
  kawayan: 'Kawayan Terminal',
  culaba: 'Virginia',
  caibiran: 'Caibiran Terminal',
  cabucgayan: 'Cabucgayan Terminal',
  biliran: 'San Isidro',
};

/** `official`: set by the Tourism Office or an admin. `estimate`: an unconfirmed figure, shown as "≈ ₱x (est.)". */
const FARE_KINDS = ['official', 'estimate'];

module.exports = { FARE_MODES, NEGOTIABLE_MODES, TOWN_MAIN_TERMINAL, FARE_KINDS };
