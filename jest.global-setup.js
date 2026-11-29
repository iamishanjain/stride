// Run the suite in a DST-observing zone so day-boundary and week tests are deterministic on every machine.
module.exports = async () => {
  process.env.TZ = 'America/New_York';
};
