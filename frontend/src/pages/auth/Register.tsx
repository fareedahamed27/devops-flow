import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { User, Mail, Lock, Calendar, Heart } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Card } from '../../components/ui/Card';
import { ChipGroup } from '../../components/ui/ChipGroup';
import { GENDERS, LIVING_ARRANGEMENTS, RELATIONSHIP_LENGTHS, RELATIONSHIP_STAGES } from '../../lib/profileOptions';
import type { User as UserType } from '../../types';

export const Register: React.FC = () => {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    age: '',
    gender: '',
    relationshipStatus: '',
    relationshipLength: '',
    livingArrangement: '',
  });
  const setField = (name: string, value: string) => setFormData((prev) => ({ ...prev, [name]: value }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { register } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFormData(prev => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    // Validation
    const newErrors: Record<string, string> = {};
    if (!formData.name) newErrors.name = 'Name is required';
    if (!formData.email) newErrors.email = 'Email is required';
    if (!formData.password) newErrors.password = 'Password is required';
    if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }
    if (!formData.age) newErrors.age = 'Age is required';
    if (!formData.gender) newErrors.gender = 'Please choose one ("Prefer not to say" is fine)';
    if (!formData.relationshipStatus) newErrors.relationshipStatus = 'Pick the stage that fits best';
    
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setIsLoading(true);
    const result = await register({
      name: formData.name,
      email: formData.email,
      password: formData.password,
      age: parseInt(formData.age),
      gender: formData.gender as UserType['gender'],
      relationshipStatus: formData.relationshipStatus as UserType['relationshipStatus'],
      relationshipLength: (formData.relationshipLength || null) as UserType['relationshipLength'],
      livingArrangement: (formData.livingArrangement || null) as UserType['livingArrangement'],
    });

    setIsLoading(false);
    if (result.success) {
      navigate('/dashboard');
    } else {
      setErrors({ general: result.message || 'Registration failed. Please try again.' });
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 sm:px-6 lg:px-8 py-12">
      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8 }}
        className="max-w-md w-full"
      >
        <Card className="p-8">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-r from-purple-600 to-pink-600 rounded-2xl mb-4">
              <Heart className="w-8 h-8 text-white" />
            </div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Create Your Account</h1>
            <p className="text-gray-600 dark:text-gray-300 mt-2">Start your relationship journey today</p>
          </div>

          {errors.general && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 px-4 py-3 rounded-lg mb-6"
            >
              {errors.general}
            </motion.div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            <Input
              type="text"
              name="name"
              label="Full Name"
              placeholder="Enter your full name"
              value={formData.name}
              onChange={handleChange}
              error={errors.name}
            />

            <Input
              type="email"
              name="email"
              label="Email Address"
              placeholder="Enter your email"
              value={formData.email}
              onChange={handleChange}
              error={errors.email}
            />

            <div className="grid grid-cols-2 gap-4">
              <Input
                type="number"
                name="age"
                label="Age"
                placeholder="Age"
                value={formData.age}
                onChange={handleChange}
                error={errors.age}
              />

            </div>

            <ChipGroup label="Gender" options={GENDERS} value={formData.gender} onChange={(v) => setField('gender', v)} error={errors.gender} />

            <ChipGroup
              label="Where are you in your relationship?"
              options={RELATIONSHIP_STAGES}
              value={formData.relationshipStatus}
              onChange={(v) => setField('relationshipStatus', v)}
              error={errors.relationshipStatus}
              columns={2}
            />

            <ChipGroup label="How long have you been together?" options={RELATIONSHIP_LENGTHS} value={formData.relationshipLength} onChange={(v) => setField('relationshipLength', v)} optional />

            <ChipGroup label="Living situation" options={LIVING_ARRANGEMENTS} value={formData.livingArrangement} onChange={(v) => setField('livingArrangement', v)} optional />

            <Input
              type="password"
              name="password"
              label="Password"
              placeholder="Create a password"
              value={formData.password}
              onChange={handleChange}
              error={errors.password}
            />

            <Input
              type="password"
              name="confirmPassword"
              label="Confirm Password"
              placeholder="Confirm your password"
              value={formData.confirmPassword}
              onChange={handleChange}
              error={errors.confirmPassword}
            />

            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={isLoading}
            >
              Create Account
            </Button>
          </form>

          <div className="mt-8 text-center">
            <p className="text-gray-600 dark:text-gray-300">
              Already have an account?{' '}
              <Link to="/login" className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 font-medium">
                Sign in here
              </Link>
            </p>
          </div>
        </Card>
      </motion.div>
    </div>
  );
};