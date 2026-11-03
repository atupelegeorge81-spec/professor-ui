'use strict';
// All SQL lives in this folder. Routes and services only call these repositories.
const misc = require('./misc');
module.exports = function createRepos(db) {
  return {
    db,
    users: require('./users')(db),
    sessions: require('./sessions')(db),
    codes: require('./codes')(db),
    assets: require('./assets')(db),
    orders: require('./orders')(db),
    entitlements: require('./entitlements')(db),
    reviews: require('./reviews')(db),
    saves: misc.saves(db),
    downloads: misc.downloads(db),
    settings: misc.settings(db),
    paymentEvents: misc.paymentEvents(db),
    rateLimits: misc.rateLimits(db),
    mailbox: misc.mailbox(db),
  };
};
