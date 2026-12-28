import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Globe,
  Instagram,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Share2,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROUTES } from '../../constants/routes';
import { useAuth } from '../../hooks/useAuth';
import {
  createArtisanProfile,
  getArtisanProfileQueryKey,
  isValidEmailValue,
  isValidLogoStringValue,
  isValidPhoneValue,
  isValidWebsiteUrlValue,
} from '../../services/artisanProfileService';
import { CraftFlowLogo } from '../../components/common/CraftFlowLogo';
import { Button, Input, Textarea } from '../../components/ui';

const ONBOARDING_STEPS = [
  { id: 1, label: 'Business Info' },
  { id: 2, label: 'Contact Details' },
  { id: 3, label: 'Links & Review' },
];

const CRAFT_SUGGESTIONS = [
  'Pottery & Ceramics',
  'Embroidery',
  'Crochet & Knitwear',
  'Handloom Weaving',
  'Handmade Jewellery',
  'Painting & Illustration',
  'Woodcraft',
];

function validateStepFields(step, values) {
  const errors = {};

  if (step === 1 || step === 'all') {
    if (!values.businessName.trim()) {
      errors.businessName = 'Business name is required.';
    }
    if (!values.craftCategory.trim()) {
      errors.craftCategory = 'Please enter your craft category.';
    }
    if (!isValidLogoStringValue(values.businessLogo)) {
      errors.businessLogo =
        'Enter a valid http(s) logo URL or leave this field blank.';
    }
  }

  if (step === 2 || step === 'all') {
    if (values.contactEmail.trim() && !isValidEmailValue(values.contactEmail)) {
      errors.contactEmail = 'Please enter a valid contact email address.';
    }
    if (values.contactPhone.trim() && !isValidPhoneValue(values.contactPhone)) {
      errors.contactPhone =
        'Please enter a valid phone number (at least 7 digits).';
    }
  }

  if (step === 3 || step === 'all') {
    if (values.website.trim() && !isValidWebsiteUrlValue(values.website)) {
      errors.website = 'Please enter a valid website URL (e.g. https://studio.com).';
    }
  }

  return errors;
}

export function OnboardingPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, clearSession } = useAuth();

  const [currentStep, setCurrentStep] = useState(1);
  const [logoPreviewFailed, setLogoPreviewFailed] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');

  const didPrefillEmailRef = useRef(false);
  const submitLockRef = useRef(false);

  const [formValues, setFormValues] = useState(() => ({
    businessName: '',
    craftCategory: '',
    businessDescription: '',
    businessLogo: '',
    contactEmail: user?.email || '',
    contactPhone: '',
    address: '',
    city: '',
    state: '',
    postalCode: '',
    country: '',
    instagram: '',
    whatsapp: '',
    facebook: '',
    website: '',
  }));

  useEffect(() => {
    if (user?.email && !didPrefillEmailRef.current) {
      didPrefillEmailRef.current = true;
      setFormValues((prev) =>
        prev.contactEmail ? prev : { ...prev, contactEmail: user.email }
      );
    }
  }, [user?.email]);

  const updateField = (field, value) => {
    if (field === 'businessLogo') {
      setLogoPreviewFailed(false);
    }
    setFormValues((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (submitError) setSubmitError('');
  };

  const createProfileMutation = useMutation({
    mutationFn: createArtisanProfile,
    onSuccess: async (createdProfile) => {
      const queryKey = getArtisanProfileQueryKey(user?.id);
      queryClient.setQueryData(queryKey, createdProfile);
      await queryClient.invalidateQueries({ queryKey });
      toast.success('Business profile created! Welcome to your CraftFlow workspace.');
      navigate(ROUTES.DASHBOARD, { replace: true });
    },
    onError: async (error) => {
      submitLockRef.current = false;
      if (error?.status === 409) {
        const queryKey = getArtisanProfileQueryKey(user?.id);
        await queryClient.invalidateQueries({ queryKey });
        toast.info('Your business profile is already set up. Opening your workspace...');
        navigate(ROUTES.DASHBOARD, { replace: true });
        return;
      }

      const message =
        error?.message || 'Unable to save your business profile. Please try again.';
      setSubmitError(message);
      toast.error(message);
    },
  });

  const handleNext = () => {
    const errors = validateStepFields(currentStep, formValues);
    if (Object.keys(errors).length > 0) {
      setFieldErrors((prev) => ({ ...prev, ...errors }));
      return;
    }
    setSubmitError('');
    setCurrentStep((prev) => Math.min(3, prev + 1));
  };

  const handleSkipStep2 = () => {
    // Allow skipping optional Step 2 details cleanly; clear invalid partial formats if left incomplete only if user confirms skip, or clear optional errors if fields are empty.
    const nextValues = { ...formValues };
    const step2Errors = validateStepFields(2, nextValues);
    if (Object.keys(step2Errors).length > 0) {
      setFieldErrors((prev) => ({ ...prev, ...step2Errors }));
      return;
    }
    setSubmitError('');
    setCurrentStep(3);
  };

  const handleBack = () => {
    setSubmitError('');
    setCurrentStep((prev) => Math.max(1, prev - 1));
  };

  const handleJumpToStep = (stepNumber) => {
    if (createProfileMutation.isPending) return;
    if (stepNumber < currentStep) {
      setSubmitError('');
      setCurrentStep(stepNumber);
      return;
    }
    if (stepNumber > currentStep) {
      const step1Errors = validateStepFields(1, formValues);
      if (Object.keys(step1Errors).length > 0) {
        setFieldErrors((prev) => ({ ...prev, ...step1Errors }));
        setCurrentStep(1);
        return;
      }
      if (stepNumber === 3) {
        const step2Errors = validateStepFields(2, formValues);
        if (Object.keys(step2Errors).length > 0) {
          setFieldErrors((prev) => ({ ...prev, ...step2Errors }));
          setCurrentStep(2);
          return;
        }
      }
      setCurrentStep(stepNumber);
    }
  };

  const handleSubmitProfile = (e) => {
    e.preventDefault();
    if (submitLockRef.current || createProfileMutation.isPending) return;

    const allErrors = validateStepFields('all', formValues);
    if (Object.keys(allErrors).length > 0) {
      setFieldErrors(allErrors);
      if (allErrors.businessName || allErrors.craftCategory || allErrors.businessLogo) {
        setCurrentStep(1);
      } else if (allErrors.contactEmail || allErrors.contactPhone) {
        setCurrentStep(2);
      } else {
        setCurrentStep(3);
      }
      return;
    }

    submitLockRef.current = true;
    setSubmitError('');
    createProfileMutation.mutate(formValues);
  };

  const handleSignOut = () => {
    clearSession();
    navigate(ROUTES.SIGN_IN, { replace: true });
  };

  const trimmedLogo = formValues.businessLogo.trim();
  const hasRenderableLogo =
    Boolean(trimmedLogo) &&
    isValidLogoStringValue(trimmedLogo) &&
    !logoPreviewFailed;

  const formattedLocationParts = [
    formValues.address.trim(),
    formValues.city.trim(),
    formValues.state.trim(),
    formValues.postalCode.trim(),
    formValues.country.trim(),
  ].filter(Boolean);

  const hasAnySocialLinks = Boolean(
    formValues.instagram.trim() ||
      formValues.whatsapp.trim() ||
      formValues.facebook.trim() ||
      formValues.website.trim()
  );

  return (
    <div className="min-h-[100dvh] w-full flex flex-col bg-brand-bg text-brand-ink relative isolate overflow-x-clip">
      {/* Fixed viewport-sized watercolor background shared with Dashboard and WorkspaceLayout */}
      <div className="cf-watercolor-wash" aria-hidden="true" />

      {/* Stationary Top Onboarding Header matching workspace header */}
      <header className="sticky top-0 z-30 w-full bg-brand-card/95 backdrop-blur-sm border-b border-brand-border shadow-[0_1px_6px_rgba(38,61,59,0.04)]">
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-4 min-w-0">
          <CraftFlowLogo size="md" subtitle="Artisan Business Workspace" />
          <div className="flex items-center gap-3 shrink-0">
            {user?.name && (
              <span className="hidden sm:inline-flex items-center px-3 py-1 rounded-full bg-brand-bg border border-brand-border text-xs font-medium text-brand-ink">
                Signed in as {user.name}
              </span>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleSignOut}
              leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
            >
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className="relative flex-1 w-full max-w-[820px] mx-auto px-4 sm:px-6 pt-6 pb-12 flex flex-col justify-center">
        {/* Three-Step Progress Indicator matching Reference Screen 4 */}
        <nav aria-label="Onboarding progress" className="mb-6">
          <ol className="flex items-center justify-between max-w-[600px] mx-auto">
            {ONBOARDING_STEPS.map((step, index) => {
              const isCompleted = currentStep > step.id;
              const isActive = currentStep === step.id;
              const isLast = index === ONBOARDING_STEPS.length - 1;

              return (
                <li
                  key={step.id}
                  className={`flex items-center ${isLast ? '' : 'flex-1'}`}
                >
                  <button
                    type="button"
                    onClick={() => handleJumpToStep(step.id)}
                    aria-current={isActive ? 'step' : undefined}
                    className="group flex flex-col sm:flex-row items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal rounded-xl px-1.5 py-1"
                  >
                    <span
                      className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-200 shrink-0 ${
                        isCompleted
                          ? 'bg-brand-teal text-white shadow-sm'
                          : isActive
                            ? 'bg-brand-teal text-white ring-4 ring-brand-mint shadow-sm'
                            : 'bg-brand-card border-2 border-brand-border text-brand-muted group-hover:border-brand-teal/50'
                      }`}
                    >
                      {isCompleted ? (
                        <Check className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
                      ) : (
                        step.id
                      )}
                    </span>
                    <span
                      className={`text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                        isActive
                          ? 'text-brand-ink'
                          : isCompleted
                            ? 'text-brand-teal'
                            : 'text-brand-muted'
                      }`}
                    >
                      {step.label}
                    </span>
                  </button>

                  {!isLast && (
                    <div
                      aria-hidden="true"
                      className="flex-1 mx-2 sm:mx-4 h-[2px] rounded-full bg-brand-border overflow-hidden"
                    >
                      <div
                        className={`h-full bg-brand-teal transition-all duration-300 ${
                          currentStep > step.id ? 'w-full' : 'w-0'
                        }`}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>

        {/* Rounded White Form Card */}
        <section className="bg-brand-card rounded-[24px] border border-brand-border shadow-[0_14px_40px_rgba(38,61,59,0.065)] p-6 sm:p-9 relative overflow-hidden">
          {submitError && (
            <div
              role="alert"
              className="mb-6 flex items-start gap-2.5 rounded-xl border border-semantic-error/30 bg-[#FEF2F2] px-4 py-3 text-xs sm:text-sm text-semantic-error"
            >
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          <form onSubmit={handleSubmitProfile} noValidate>
            {/* STEP 1 — Business Information */}
            {currentStep === 1 && (
              <div key="step-1" className="cf-animate-fade-up space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-brand-border/70 pb-4">
                  <div>
                    <h1 className="font-display text-2xl sm:text-[28px] font-bold text-brand-ink tracking-tight">
                      Tell Us About Your Business
                    </h1>
                    <p className="text-sm text-brand-muted mt-1">
                      Set up your artisan profile to personalize your CraftFlow workspace.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 self-start sm:self-center px-3 py-1 rounded-full bg-[#FCEBE5] text-[#B8442F] text-xs font-semibold shrink-0">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Step 1 of 3
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                  {/* Left Studio Crest / Logo Preview Panel matching Screen 4 */}
                  <div className="md:col-span-4 space-y-3">
                    <div className="rounded-2xl bg-gradient-to-br from-[#EDF7F3] via-[#F7FBFA] to-[#FCEEE9] border border-brand-border p-5 flex flex-col items-center justify-center text-center min-h-[205px] relative overflow-hidden">
                      {hasRenderableLogo ? (
                        <img
                          src={trimmedLogo}
                          alt="Business logo preview"
                          onError={() => setLogoPreviewFailed(true)}
                          className="h-24 w-24 rounded-2xl object-cover border border-brand-border bg-white shadow-sm"
                        />
                      ) : (
                        <div className="flex flex-col items-center">
                          <div className="h-20 w-20 rounded-2xl bg-white/90 border border-brand-border flex items-center justify-center shadow-xs mb-3">
                            <CraftFlowLogo showText={false} size="lg" />
                          </div>
                          <p className="text-xs font-semibold text-brand-ink">
                            {formValues.businessName.trim() || 'Your Artisan Studio'}
                          </p>
                          <p className="text-[11px] text-brand-muted mt-0.5">
                            {formValues.craftCategory.trim() || 'Handmade Creations'}
                          </p>
                        </div>
                      )}
                    </div>

                    <Input
                      id="onboarding-business-logo"
                      name="businessLogo"
                      label="Business Logo URL"
                      value={formValues.businessLogo}
                      onChange={(e) => updateField('businessLogo', e.target.value)}
                      error={fieldErrors.businessLogo}
                      hint="Optional public image URL supported by your profile."
                      placeholder="https://example.com/studio-logo.png"
                    />
                  </div>

                  {/* Right Business Fields */}
                  <div className="md:col-span-8 space-y-4">
                    <Input
                      id="onboarding-business-name"
                      name="businessName"
                      label="Business Name"
                      required
                      value={formValues.businessName}
                      onChange={(e) => updateField('businessName', e.target.value)}
                      error={fieldErrors.businessName}
                      leftIcon={<Building2 className="h-4 w-4" aria-hidden="true" />}
                      placeholder="e.g. Rohitha's Handicrafts"
                      autoFocus
                    />

                    <div>
                      <Input
                        id="onboarding-craft-category"
                        name="craftCategory"
                        label="Craft Category"
                        required
                        value={formValues.craftCategory}
                        onChange={(e) => updateField('craftCategory', e.target.value)}
                        error={fieldErrors.craftCategory}
                        hint="Enter any craft discipline — your specialty is never limited to a preset list."
                        placeholder="e.g. Pottery, Embroidery, Weaving, Crochet, Jewellery..."
                      />
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {CRAFT_SUGGESTIONS.map((suggestion) => {
                          const isSelected =
                            formValues.craftCategory.trim().toLowerCase() ===
                            suggestion.toLowerCase();
                          return (
                            <button
                              key={suggestion}
                              type="button"
                              onClick={() => updateField('craftCategory', suggestion)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                                isSelected
                                  ? 'bg-brand-teal text-white border-brand-teal'
                                  : 'bg-[#F4F9F7] text-brand-ink border-brand-border hover:bg-brand-mint-subtle hover:border-brand-teal/40'
                              }`}
                            >
                              {suggestion}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <Textarea
                      id="onboarding-business-description"
                      name="businessDescription"
                      label="Business Description"
                      rows={3}
                      value={formValues.businessDescription}
                      onChange={(e) => updateField('businessDescription', e.target.value)}
                      placeholder="Describe your handmade work, custom commissions, and artistic style..."
                      hint="Optional — helps personalize your business summary."
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-brand-border/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-brand-muted">
                    Fields marked with <span className="text-brand-coral-strong font-semibold">*</span> are required.
                  </p>
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    onClick={handleNext}
                    rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                  >
                    Next: Contact Details
                  </Button>
                </div>
              </div>
            )}

            {/* STEP 2 — Contact Information */}
            {currentStep === 2 && (
              <div key="step-2" className="cf-animate-fade-up space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-brand-border/70 pb-4">
                  <div>
                    <h1 className="font-display text-2xl sm:text-[28px] font-bold text-brand-ink tracking-tight">
                      Studio Contact Details
                    </h1>
                    <p className="text-sm text-brand-muted mt-1">
                      Add your contact and studio address details, or skip optional fields for now.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 self-start sm:self-center px-3 py-1 rounded-full bg-brand-mint-subtle text-brand-teal text-xs font-semibold shrink-0">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    Step 2 of 3
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    id="onboarding-contact-email"
                    name="contactEmail"
                    type="email"
                    label="Contact Email"
                    value={formValues.contactEmail}
                    onChange={(e) => updateField('contactEmail', e.target.value)}
                    error={fieldErrors.contactEmail}
                    leftIcon={<Mail className="h-4 w-4" aria-hidden="true" />}
                    placeholder="studio@example.com"
                    hint="Prefilled from your account email — editable anytime."
                  />

                  <Input
                    id="onboarding-contact-phone"
                    name="contactPhone"
                    type="tel"
                    label="Contact Phone Number"
                    value={formValues.contactPhone}
                    onChange={(e) => updateField('contactPhone', e.target.value)}
                    error={fieldErrors.contactPhone}
                    leftIcon={<Phone className="h-4 w-4" aria-hidden="true" />}
                    placeholder="e.g. +91 98765 43210"
                    hint="Optional — at least 7 digits if provided."
                  />

                  <Input
                    id="onboarding-address"
                    name="address"
                    label="Business / Studio Address"
                    wrapperClassName="sm:col-span-2"
                    value={formValues.address}
                    onChange={(e) => updateField('address', e.target.value)}
                    leftIcon={<MapPin className="h-4 w-4" aria-hidden="true" />}
                    placeholder="Street address, studio suite, or locality"
                  />

                  <Input
                    id="onboarding-city"
                    name="city"
                    label="City"
                    value={formValues.city}
                    onChange={(e) => updateField('city', e.target.value)}
                    placeholder="e.g. Vijayawada"
                  />

                  <Input
                    id="onboarding-state"
                    name="state"
                    label="State / Region"
                    value={formValues.state}
                    onChange={(e) => updateField('state', e.target.value)}
                    placeholder="e.g. Andhra Pradesh"
                  />

                  <Input
                    id="onboarding-postal-code"
                    name="postalCode"
                    label="Postal Code"
                    value={formValues.postalCode}
                    onChange={(e) => updateField('postalCode', e.target.value)}
                    placeholder="e.g. 520001"
                  />

                  <Input
                    id="onboarding-country"
                    name="country"
                    label="Country"
                    value={formValues.country}
                    onChange={(e) => updateField('country', e.target.value)}
                    placeholder="e.g. India"
                  />
                </div>

                <div className="pt-4 border-t border-brand-border/80 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={handleBack}
                    leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
                  >
                    Back
                  </Button>

                  <div className="flex flex-wrap items-center justify-end gap-2.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="md"
                      onClick={handleSkipStep2}
                    >
                      Skip Optional Fields
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="lg"
                      onClick={handleNext}
                      rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    >
                      Next: Links &amp; Review
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3 — Business Links and Review */}
            {currentStep === 3 && (
              <div key="step-3" className="cf-animate-fade-up space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-brand-border/70 pb-4">
                  <div>
                    <h1 className="font-display text-2xl sm:text-[28px] font-bold text-brand-ink tracking-tight">
                      Business Links &amp; Review
                    </h1>
                    <p className="text-sm text-brand-muted mt-1">
                      Optionally add your studio web links and review everything before completing setup.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 self-start sm:self-center px-3 py-1 rounded-full bg-[#FCEBE5] text-[#B8442F] text-xs font-semibold shrink-0">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Step 3 of 3
                  </span>
                </div>

                {/* Optional Social Links */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-brand-ink flex items-center gap-2">
                      <Share2 className="h-4 w-4 text-brand-teal" aria-hidden="true" />
                      Optional Studio Links
                    </h2>
                    <span className="text-[11px] text-brand-muted">
                      Stored as profile reference details only
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      id="onboarding-instagram"
                      name="instagram"
                      label="Instagram"
                      value={formValues.instagram}
                      onChange={(e) => updateField('instagram', e.target.value)}
                      leftIcon={<Instagram className="h-4 w-4" aria-hidden="true" />}
                      placeholder="@rohithashandicrafts"
                    />

                    <Input
                      id="onboarding-whatsapp"
                      name="whatsapp"
                      label="WhatsApp"
                      value={formValues.whatsapp}
                      onChange={(e) => updateField('whatsapp', e.target.value)}
                      leftIcon={<MessageCircle className="h-4 w-4" aria-hidden="true" />}
                      placeholder="+91 98765 43210"
                    />

                    <Input
                      id="onboarding-facebook"
                      name="facebook"
                      label="Facebook"
                      value={formValues.facebook}
                      onChange={(e) => updateField('facebook', e.target.value)}
                      leftIcon={<Share2 className="h-4 w-4" aria-hidden="true" />}
                      placeholder="facebook.com/yourstudio"
                    />

                    <Input
                      id="onboarding-website"
                      name="website"
                      label="Website"
                      value={formValues.website}
                      onChange={(e) => updateField('website', e.target.value)}
                      error={fieldErrors.website}
                      leftIcon={<Globe className="h-4 w-4" aria-hidden="true" />}
                      placeholder="https://yourstudio.com"
                    />
                  </div>
                </div>

                {/* Summary Review Box */}
                <div className="rounded-2xl bg-[#F4F9F7] border border-brand-border p-5 space-y-4">
                  <h2 className="font-display text-lg font-bold text-brand-ink">
                    Profile Summary
                  </h2>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Summary: Business Info */}
                    <div className="rounded-xl bg-brand-card border border-brand-border/90 p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-brand-teal">
                          Business Info
                        </span>
                        <button
                          type="button"
                          onClick={() => handleJumpToStep(1)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-coral-strong hover:underline"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          Edit
                        </button>
                      </div>
                      <p className="text-sm font-semibold text-brand-ink">
                        {formValues.businessName.trim()}
                      </p>
                      <p className="text-xs font-medium text-brand-teal">
                        {formValues.craftCategory.trim()}
                      </p>
                      <p className="text-xs text-brand-muted line-clamp-2">
                        {formValues.businessDescription.trim() ||
                          'No business description added yet.'}
                      </p>
                    </div>

                    {/* Summary: Contact Details */}
                    <div className="rounded-xl bg-brand-card border border-brand-border/90 p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-brand-teal">
                          Contact Details
                        </span>
                        <button
                          type="button"
                          onClick={() => handleJumpToStep(2)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-coral-strong hover:underline"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          Edit
                        </button>
                      </div>
                      <p className="text-xs text-brand-ink">
                        <span className="font-medium text-brand-muted">Email: </span>
                        {formValues.contactEmail.trim() || 'Not provided'}
                      </p>
                      <p className="text-xs text-brand-ink">
                        <span className="font-medium text-brand-muted">Phone: </span>
                        {formValues.contactPhone.trim() || 'Not provided'}
                      </p>
                      <p className="text-xs text-brand-ink">
                        <span className="font-medium text-brand-muted">Location: </span>
                        {formattedLocationParts.length > 0
                          ? formattedLocationParts.join(', ')
                          : 'Not provided'}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl bg-brand-card border border-brand-border/90 p-3.5 text-xs text-brand-muted flex flex-wrap items-center gap-x-5 gap-y-1.5">
                    <span className="font-semibold text-brand-teal uppercase tracking-wide">
                      Links:
                    </span>
                    {hasAnySocialLinks ? (
                      <>
                        {formValues.instagram.trim() && (
                          <span className="text-brand-ink">
                            Instagram: {formValues.instagram.trim()}
                          </span>
                        )}
                        {formValues.whatsapp.trim() && (
                          <span className="text-brand-ink">
                            WhatsApp: {formValues.whatsapp.trim()}
                          </span>
                        )}
                        {formValues.facebook.trim() && (
                          <span className="text-brand-ink">
                            Facebook: {formValues.facebook.trim()}
                          </span>
                        )}
                        {formValues.website.trim() && (
                          <span className="text-brand-ink">
                            Website: {formValues.website.trim()}
                          </span>
                        )}
                      </>
                    ) : (
                      <span>No optional links added (you can add them later in Settings).</span>
                    )}
                  </div>
                </div>

                <div className="pt-4 border-t border-brand-border/80 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    disabled={createProfileMutation.isPending}
                    onClick={handleBack}
                    leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
                  >
                    Back
                  </Button>

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    loading={createProfileMutation.isPending}
                    disabled={createProfileMutation.isPending}
                    rightIcon={
                      !createProfileMutation.isPending ? (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      ) : null
                    }
                  >
                    {createProfileMutation.isPending
                      ? 'Saving Studio Profile...'
                      : 'Complete Setup'}
                  </Button>
                </div>
              </div>
            )}
          </form>
        </section>
      </main>
    </div>
  );
}
