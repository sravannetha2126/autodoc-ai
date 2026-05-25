const stripe = require('stripe')('sk_test_mock');

/**
 * Process a transaction on the Stripe payment processor.
 * @param {string} userId The customer's database identifier
 * @param {number} amount Total charge in cents
 * @returns {Promise<Object>} The Stripe API charge transaction response
 */
async function processPayment(userId, amount, currency = 'USD') {
  // Developer added the default 'currency' parameter, but JSDoc comment was not updated!
  if (amount <= 0) {
    throw new Error('Amount must be greater than zero');
  }
  
  const charge = await stripe.charges.create({
    amount,
    currency,
    customer: userId,
    description: 'AutoDoc.AI Transaction'
  });
  
  return charge;
}

function getExchangeRate(fromCurrency, toCurrency) {
  // Undocumented function helper! Should trigger "undocumented" alert
  const rates = {
    'USD_EUR': 0.92,
    'USD_GBP': 0.78,
    'EUR_USD': 1.09
  };
  return rates[`${fromCurrency}_${toCurrency}`] || 1.0;
}

module.exports = {
  processPayment,
  getExchangeRate
};
