const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();
const User = require('../models/User');

const publicUser = user => ({
    _id: user._id,
    username: user.username,
    email: user.email,
    role: user.role,
});

// POST /api/users/login
router.post('/login', async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ message: 'Email and password are required' });
    }

    try {
        const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
        if (!user) {
            return res.status(401).json({ message: 'Invalid email or password' });
        }

        const hashedPassword = /^\$2[aby]\$/.test(user.password);
        const passwordMatches = hashedPassword
            ? await bcrypt.compare(password, user.password)
            : user.password === password;

        if (!passwordMatches) {
            return res.status(401).json({ message: 'Invalid email or password' });
        }

        // Upgrade accounts created before hashing when their owner next signs in.
        if (!hashedPassword) {
            user.password = await bcrypt.hash(password, 12);
            await user.save();
        }

        return res.json(publicUser(user));
    } catch (err) {
        console.error('Login error:', err);
        return res.status(500).json({ message: 'Unable to sign in right now' });
    }
});

// POST /api/users/signup
router.post('/signup', async (req, res) => {
    const { username, email, password, role } = req.body;

    if (!username || !email || !password || !role) {
        return res.status(400).json({ message: 'All fields are required' });
    }

    try {
        const normalizedEmail = email.toLowerCase();
        const existingUser = await User.findOne({ email: normalizedEmail });
        if (existingUser) {
            return res.status(400).json({ message: 'User with this email already exists' });
        }

        const newUser = new User({
            username,
            email: normalizedEmail,
            password: await bcrypt.hash(password, 12),
            role,
        });

        await newUser.save();

        return res.status(201).json({
            ...publicUser(newUser),
            message: 'User registered successfully',
        });
    } catch (err) {
        console.error('Signup error:', err);
        return res.status(500).json({ message: 'Server error during signup. Ensure MongoDB is running.' });
    }
});

module.exports = router;
