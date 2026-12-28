import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { ROUTES } from '../../constants/routes';
import { fetchArtisanProfileStatus, loginOwner } from '../../services/authService';
import { useAuth } from '../../hooks/useAuth';
import { useAuthStore } from '../../stores/authStore';
import { CraftFlowLogo } from '../../components/common/CraftFlowLogo';
import { Button, Input } from '../../components/ui';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SignInPage() {
  const navigate = useNavigate();
  const { isAuthenticated, isHydrated } = useAuth();
  const setSession = useAuthStore((s) => s.setSession);
  const didSubmitRef = useRef(false);

  useEffect(() => {
    if (!didSubmitRef.current && isHydrated && isAuthenticated) {
      navigate(ROUTES.DASHBOARD, { replace: true });
    }
  }, [isHydrated, isAuthenticated, navigate]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validate = () => {
    const errors = {};
    if (!email.trim()) {
      errors.email = 'Email address is required';
    } else if (!EMAIL_REGEX.test(email.trim())) {
      errors.email = 'Please enter a valid email address';
    }

    if (!password) {
      errors.password = 'Password is required';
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
      const authData = await loginOwner({ email, password });
      if (!authData?.token || !authData?.user) {
        throw new Error('Unexpected authentication response from server.');
      }

      // Verify whether ArtisanProfile exists without masking network/server errors as missing profiles
      const { hasProfile } = await fetchArtisanProfileStatus(authData.token);
      setSession(authData.user, authData.token);
      toast.success(`Welcome back, ${authData.user.name}!`);
      navigate(hasProfile ? ROUTES.DASHBOARD : ROUTES.ONBOARDING, {
        replace: true,
      });
    } catch (error) {
      setFormError(error.message || 'Sign in failed. Please check your credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative flex-1 flex items-center justify-center px-4 py-6 sm:py-10">
      <div className="relative z-10 w-full max-w-[940px] rounded-3xl bg-brand-card border border-brand-border shadow-[0_12px_36px_rgba(38,61,59,0.06)] grid md:grid-cols-12 overflow-hidden cf-animate-fade-up">
        {/* Left Artistic Craft Panel */}
        <div className="md:col-span-5 bg-[#F3FAF7] border-b md:border-b-0 md:border-r border-brand-border/80 flex flex-col items-center justify-center p-6 sm:p-8">
          <img
            src="/images/auth-signin-crafts.jpg"
            alt="Handmade ceramic vase with wooden paintbrushes, coral yarn ball, thread spool, and beads"
            className="w-48 sm:w-64 md:w-full max-w-[300px] h-auto object-contain cf-illustration-blend brightness-[1.02] select-none pointer-events-none"
          />
          <p className="hidden md:block text-center text-xs text-brand-muted mt-3 max-w-[230px]">
            Pottery, weaving, painting, embroidery &amp; handmade creations — organized with care.
          </p>
        </div>

        {/* Right Sign In Form Panel */}
        <div className="md:col-span-7 p-6 sm:p-10 lg:p-12 flex flex-col justify-center">
          <div className="flex justify-center mb-6">
            <Link to={ROUTES.HOME}>
              <CraftFlowLogo />
            </Link>
          </div>

          <div className="text-center mb-6 space-y-1">
            <h1 className="font-display text-2xl sm:text-[28px] font-bold text-brand-ink">
              Welcome Back!
            </h1>
            <p className="text-sm text-brand-muted">
              Sign in to your artisan workspace
            </p>
          </div>

          {formError && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#F4C2BD] bg-semantic-error-bg px-3.5 py-2.5 text-sm text-[#B02A1E]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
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
              autoComplete="current-password"
              placeholder="Enter your password"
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

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={isSubmitting}
              className="w-full mt-2"
            >
              {isSubmitting ? 'Signing In...' : 'Sign In'}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-brand-muted">
            New to CraftFlow?{' '}
            <Link
              to={ROUTES.SIGN_UP}
              className="font-semibold text-brand-coral-strong hover:text-brand-teal transition-colors"
            >
              Create an Account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
