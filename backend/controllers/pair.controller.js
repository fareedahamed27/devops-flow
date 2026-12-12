const crypto = require('crypto');
const pool = require('../db');
const emailService = require('../services/emailService');

// Generate a unique 5-digit pair ID
const generatePairId = async (req, res) => {
  try {
    const userId = req.user.id;

    // Check if user already has a pair ID
    const existingResult = await pool.query(
      'SELECT pair_id FROM user_pair_ids WHERE user_id = $1',
      [userId]
    );

    if (existingResult.rows.length > 0) {
      return res.json({
        success: true,
        data: {
          pairId: existingResult.rows[0].pair_id,
          isConnected: false
        }
      });
    }

    // Generate a unique 5-character code from a cryptographically secure source.
    // Unambiguous alphabet (no 0/O, 1/I/L). Uniqueness is enforced by the DB constraint.
    const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let pairId = null;
    for (let attempt = 0; attempt < 10 && !pairId; attempt++) {
      const candidate = Array.from({ length: 5 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
      const inserted = await pool.query(
        `INSERT INTO user_pair_ids (user_id, pair_id) VALUES ($1, $2)
         ON CONFLICT DO NOTHING RETURNING pair_id`,
        [userId, candidate]
      );
      if (inserted.rows.length > 0) {
        pairId = inserted.rows[0].pair_id;
      } else {
        // Either the code collided or this user got a code concurrently
        const mine = await pool.query('SELECT pair_id FROM user_pair_ids WHERE user_id = $1', [userId]);
        if (mine.rows.length > 0) pairId = mine.rows[0].pair_id;
      }
    }
    if (!pairId) throw new Error('Could not allocate a unique pair ID');

    // Notify in the background — never make the user wait on SMTP
    emailService.sendPairIdGeneratedEmail(req.user.email, req.user.name, pairId)
      .catch((emailError) => console.error('Failed to send pair ID email:', emailError.message));

    res.json({
      success: true,
      message: 'Pair ID generated successfully',
      data: {
        pairId,
        isConnected: false
      }
    });
  } catch (error) {
    console.error('Generate pair ID error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

// Connect with a partner using their pair ID
const connectWithPairId = async (req, res) => {
  try {
    const { pairId } = req.body;
    const userId = req.user.id;

    if (typeof pairId !== 'string' || pairId.trim().length !== 5) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid 5-digit Pair ID'
      });
    }

    // Find the partner by pair ID
    const partnerResult = await pool.query(
      `SELECT upi.user_id, u.name, u.email 
       FROM user_pair_ids upi
       JOIN users u ON upi.user_id = u.id
       WHERE upi.pair_id = $1 AND upi.user_id != $2`,
      [pairId.trim().toUpperCase(), userId]
    );

    if (partnerResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Pair ID not found or belongs to you'
      });
    }

    const partner = partnerResult.rows[0];

    // One partner at a time: neither person may already be in a couple
    const existingCouple = await pool.query(
      `SELECT partner_a_id, partner_b_id FROM couples
       WHERE partner_a_id = ANY($1::int[]) OR partner_b_id = ANY($1::int[])`,
      [[userId, partner.user_id]]
    );

    if (existingCouple.rows.length > 0) {
      const together = existingCouple.rows.some((c) =>
        [c.partner_a_id, c.partner_b_id].includes(userId) && [c.partner_a_id, c.partner_b_id].includes(partner.user_id));
      const meTaken = existingCouple.rows.some((c) => c.partner_a_id === userId || c.partner_b_id === userId);
      return res.status(400).json({
        success: false,
        message: together
          ? 'You are already connected with this partner'
          : meTaken
            ? 'You are already connected with a partner. Disconnect first to pair with someone new.'
            : 'This Pair ID belongs to someone who is already connected with a partner'
      });
    }

    // Create couple connection
    const coupleResult = await pool.query(
      'INSERT INTO couples (partner_a_id, partner_b_id) VALUES ($1, $2) RETURNING id, paired_at',
      [userId, partner.user_id]
    );

    // Create notifications for both users in one statement
    await pool.query(
      `INSERT INTO notifications (user_id, title, message, type) VALUES
         ($1, 'New Partner Connection!', $2, 'pair_connected'),
         ($3, 'Successfully Connected!', $4, 'pair_success')`,
      [
        partner.user_id,
        `${req.user.name || req.user.username} connected with you using your Pair ID`,
        userId,
        `You are now connected with ${partner.name}! Explore your relationship insights together.`
      ]
    );

    // Confirmation emails go out in the background, in parallel
    Promise.allSettled([
      emailService.sendPairingSuccessEmail(req.user.email, req.user.name, partner.name),
      emailService.sendPairingSuccessEmail(partner.email, partner.name, req.user.name),
    ]).then((results) => results
      .filter((r) => r.status === 'rejected')
      .forEach((r) => console.error('Failed to send pairing email:', r.reason?.message)));

    res.json({
      success: true,
      message: 'Successfully connected with your partner!',
      data: {
        coupleId: coupleResult.rows[0].id,
        isConnected: true,
        partnerName: partner.name,
        partnerEmail: partner.email,
        pairedAt: coupleResult.rows[0].paired_at
      }
    });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(400).json({ success: false, message: 'You are already connected with this partner' });
    }
    console.error('Connect with pair ID error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

// Get user's pair status with detailed partner information
const getPairStatus = async (req, res) => {
  try {
    const userId = req.user.id;

    // Get user's pair ID
    const pairIdResult = await pool.query(
      'SELECT pair_id FROM user_pair_ids WHERE user_id = $1',
      [userId]
    );

    // Check if connected to a partner
    const coupleResult = await pool.query(
      `SELECT c.id, c.paired_at,
              CASE 
                WHEN c.partner_a_id = $1 THEN u2.name
                ELSE u1.name
              END as partner_name,
              CASE 
                WHEN c.partner_a_id = $1 THEN u2.email
                ELSE u1.email
              END as partner_email,
              CASE 
                WHEN c.partner_a_id = $1 THEN u2.id
                ELSE u1.id
              END as partner_id
       FROM couples c
       JOIN users u1 ON c.partner_a_id = u1.id
       JOIN users u2 ON c.partner_b_id = u2.id
       WHERE c.partner_a_id = $1 OR c.partner_b_id = $1`,
      [userId]
    );

    const isConnected = coupleResult.rows.length > 0;
    const pairId = pairIdResult.rows.length > 0 ? pairIdResult.rows[0].pair_id : '';

    let partnerQuestionnaireTaken = false;
    let partnerReportGenerated = false;
    
    if (isConnected) {
      const partnerId = coupleResult.rows[0].partner_id;
      
      // Check if partner has completed questionnaire
      const partnerSessionResult = await pool.query(
        'SELECT id FROM user_questionnaire_sessions WHERE user_id = $1 AND status = $2',
        [partnerId, 'completed']
      );
      
      partnerQuestionnaireTaken = partnerSessionResult.rows.length > 0;

      // Check if partner has generated a report
      const partnerReportResult = await pool.query(
        'SELECT id FROM ai_reports WHERE user_id = $1',
        [partnerId]
      );
      
      partnerReportGenerated = partnerReportResult.rows.length > 0;
    }

    res.json({
      success: true,
      data: {
        pairId,
        isConnected,
        partnerName: isConnected ? coupleResult.rows[0].partner_name : null,
        partnerEmail: isConnected ? coupleResult.rows[0].partner_email : null,
        pairedAt: isConnected ? coupleResult.rows[0].paired_at : null,
        partnerQuestionnaireTaken,
        partnerReportGenerated
      }
    });
  } catch (error) {
    console.error('Get pair status error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

// Disconnect from partner
const disconnectPartner = async (req, res) => {
  try {
    const userId = req.user.id;

    // Find and delete couple connection
    const result = await pool.query(
      'DELETE FROM couples WHERE partner_a_id = $1 OR partner_b_id = $1 RETURNING *',
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'No partner connection found'
      });
    }

    res.json({
      success: true,
      message: 'Successfully disconnected from partner'
    });
  } catch (error) {
    console.error('Disconnect partner error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

module.exports = {
  generatePairId,
  connectWithPairId,
  getPairStatus,
  disconnectPartner
};