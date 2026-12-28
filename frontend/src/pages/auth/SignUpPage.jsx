import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { toast } from 'sonner';
import { ROUTES } from '../../constants/routes';
import { registerOwner } from '../../services/authService';
import { useAuth } from '../../hooks/useAuth';
import { useAuthStore } from '../../stores/authStore';
import { CraftFlowLogo } from '../../components/common/CraftFlowLogo';
import { Button, Input } from '../../components/ui';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SignUpPage() {
  const navigate = useNavigate();
  const { isAuthenticated, isHydrated } = useAuth();
  const setSession = useAuthStore((s) => s.setSession);
  const didSubmitRef = useRef(false);

  useEffect(() => {
    if (!didSubmitRef.current && isHydrated && isAuthenticated) {
      navigate(ROUTES.DASHBOARD, { replace: true });
    }
  }, [isHydrated, isAuthenticated, navigate]);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validate = () => {
    const errors = {};
    if (!name.trim()) {
      errors.name = 'Full name is required';
    }

    if (!email.trim()) {
      errors.email = 'Email address is required';
    } else if (!EMAIL_REGEX.test(email.trim())) {
      errors.email = 'Please provide a valid email address';
    }

    if (!password) {
      errors.password = 'Password is required';
    } else if (password.length < 6) {
      errors.password = 'Password must be at least 6 characters long';
    }

    if (!confirmPassword) {
      errors.confirmPassword = 'Please confirm your password';
    } else if (confirmPassword !== password) {
      errors.confirmPassword = 'Passwords do not match';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!validate()) return;

    didSubmitRef.current = true;
    setIsSubmitting(true);
    try {
      const authData = await registerOwner({ name, email, password });
      if (!authData?.token || !authData?.user) {
        throw new Error('Unexpected registration response from server.');
      }

      setSession(authData.user, authData.token);
      toast.success('Artisan account created! Let’s set up your business profile.');
      navigate(ROUTES.ONBOARDING, { replace: true });
    } catch (error) {
      setFormError(error.message || 'Unable to create account. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative flex-1 flex items-center justify-center px-4 py-5 sm:py-8">
      <div className="relative z-10 w-full max-w-[960px] rounded-3xl bg-brand-card border border-brand-border shadow-[0_12px_36px_rgba(38,61,59,0.06)] grid md:grid-cols-12 overflow-hidden cf-animate-fade-up">
        {/* Left Complementary Craft Illustration */}
        <div className="md:col-span-5 bg-[#F3FAF7] border-b md:border-b-0 md:border-r border-brand-border/80 flex flex-col items-center justify-center p-6 sm:p-8">
          <img
            src="/images/auth-signup-crafts.jpg"
            alt="Woven craft basket with yarn balls, wooden crochet hooks, and handwoven cloth"
            className="w-48 sm:w-64 md:w-full max-w-[300px] h-auto object-contain cf-illustration-blend brightness-[1.02] select-none pointer-events-none"
          />
          <p className="hidden md:block text-center text-xs text-brand-muted mt-3 max-w-[240px]">
            Built exclusively for independent artisans managing custom client orders.
          </p>
        </div>

        {/* Right Sign Up Form */}
        <div className="md:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
          <div className="flex justify-center mb-4">
            <Link to={ROUTES.HOME}>
              <CraftFlowLogo />
            </Link>
          </div>

          <div className="text-center mb-4 space-y-1">
            <h1 className="font-display text-2xl sm:text-[26px] font-bold text-brand-ink">
              Create Your Artisan Account
            </h1>
            <p className="text-sm text-brand-muted">
              Join CraftFlow and manage your creative business
            </p>
          </div>

          {formError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#F4C2BD] bg-semantic-error-bg px-3.5 py-2.5 text-sm text-[#B02A1E]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
            <Input
              label="Full Name"
              type="text"
              name="name"
              autoComplete="name"
              placeholder="e.g. Rohitha Crafts"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (fieldErrors.name) {
                  setFieldErrors((prev) => ({ ...prev, name: '' }));
                }
              }}
              error={fieldErrors.name}
              leftIcon={<User className="h-4 w-4" aria-hidden="true" />}
              required
            />

            <Input
              label="Email Address"
              type="email"
              name="email"
              autoComplete="email"
              placeholder="artisan@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) {
                  setFieldErrors((prev) => ({ ...prev, email: '' }));
                }
              }}
              error={fieldErrors.email}
              leftIcon={<Mail className="h-4 w-4" aria-hidden="true" />}
              required
            />

            <Input
              label="Password"
              type={showPassword ? 'text' : 'password'}
              name="password"
              autoComplete="new-password"
              placeholder="Minimum 6 characters"
              hint={!fieldErrors.password ? 'Must be at least 6 characters long' : undefined}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: '' }));
                }
              }}
              error={fieldErrors.password}
              leftIcon={<Lock className="h-4 w-4" aria-hidden="true" />}
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="p-1.5 rounded-lg text-brand-muted hover:text-brand-ink hover:bg-brand-mint-subtle transition-colors"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              }
              required
            />

            <Input
              label="Confirm Password"
              type={showConfirmPassword ? 'text' : 'password'}
              name="confirmPassword"
              autoComplete="new-password"
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (fieldErrors.confirmPassword) {
                  setFieldErrors((prev) => ({ ...prev, confirmPassword: '' }));
                }
              }}
              error={fieldErrors.confirmPassword}
              leftIcon={<Lock className="h-4 w-4" aria-hidden="true" />}
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="p-1.5 rounded-lg text-brand-muted hover:text-brand-ink hover:bg-brand-mint-subtle transition-colors"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              }
              required
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={isSubmitting}
              className="w-full mt-2"
            >
              {isSubmitting ? 'Creating Account...' : 'Create Account'}
            </Button>
          </form>

          <p className="mt-5 text-center text-sm text-brand-muted">
            Already have an account?{' '}
            <Link
              to={ROUTES.SIGN_IN}
              className="font-semibold text-brand-coral-strong hover:text-brand-teal transition-colors"
            >
              Sign In
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
