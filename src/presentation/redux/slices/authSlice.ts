import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { STORAGE_KEYS } from '../../../constants/appConstants';
import { AuthRepositoryImpl } from '../../../data/repository/AuthRepositoryImpl';
import { User } from '../../../domain/models/User';
import { LoginUseCase } from '../../../domain/usecases/LoginUseCase';
import {
  AttachEmailUseCase,
  AttachPhoneUseCase,
  CompleteVerifyEmailUseCase,
  CompleteVerifyPhoneUseCase,
  SendOtpUseCase,
  SignInWithAppleUseCase,
  SignInWithGoogleUseCase,
  VerifyOtpUseCase,
} from '../../../domain/usecases/authUseCases';
import { AuthVerifyOtpResult } from '../../../utils/authResponseUtils';
import { storage } from '../../../utils/storage';
import { clearChatState } from './chatSlice';
import { resetPresenceState } from '../../../data/network/presenceSocket';
import { ensureSocketReadyForUser } from '../../../data/network/chatSocket';
import { attachPresenceListeners } from '../../../data/network/presenceSocket';
import {
  getDeviceTokenSilently,
  registerForPushNotifications,
  unregisterPushNotifications,
} from '../../../services/notification/notificationService';
import { AppleSignInRequestDto, SendOtpRequestDTO, VerifyOtpRequestDto } from '../../../data/dto/authDto';
import { AuthJourneyState } from '../../../types/authJourney.types';
import {
  mergeAuthJourney,
  resolveNextAuthJourneyStep,
  resolveNextAuthJourneyStepForOAuth,
} from '../../../utils/authJourneyUtils';

const repo = new AuthRepositoryImpl();
const loginUseCase = new LoginUseCase(repo);
const sendOtpUseCase = new SendOtpUseCase(repo);
const verifyOtpUseCase = new VerifyOtpUseCase(repo);
const attachEmailUseCase = new AttachEmailUseCase(repo);
const attachPhoneUseCase = new AttachPhoneUseCase(repo);
const completeVerifyEmailUseCase = new CompleteVerifyEmailUseCase(repo);
const completeVerifyPhoneUseCase = new CompleteVerifyPhoneUseCase(repo);
const signInWithGoogleUseCase = new SignInWithGoogleUseCase(repo);
const signInWithAppleUseCase = new SignInWithAppleUseCase(repo);

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  otpSession: SendOtpRequestDTO | null;
  authJourney: AuthJourneyState | null;
  loading: boolean;
  isGuest: boolean;
  isAuthenticated: boolean;
  error: string | null;
}

const initialState: AuthState = {
  user: null,
  accessToken: null,
  refreshToken: null,
  otpSession: null,
  authJourney: null,
  loading: false,
  isGuest: false,
  isAuthenticated: false,
  error: null,
};

export const loginUser = createAsyncThunk(
  'auth/loginUser',
  async ({ email, password }: { email: string; password: string }, { dispatch }) => {
    const session = await loginUseCase.execute(email, password);
    await repo.storeSession(session);
    if (session.user?.id) {
      await ensureSocketReadyForUser(session.user.id);
      attachPresenceListeners(dispatch).catch(() => undefined);
      registerForPushNotifications().catch(() => undefined);
    }
    return session;
  },
);

export const sendOtp = createAsyncThunk(
  'auth/sendOtp',
  async (request: SendOtpRequestDTO, { rejectWithValue }) => {
    try {
      // Linking a second channel onto an already-verified account (registration's
      // phone→email or email→phone step) must go through the dedicated attach
      // endpoints, which correlate by the already-verified channel — the generic
      // send-otp endpoint has no such correlation and would create a disconnected
      // duplicate account instead of completing the current one.
      if (request.linkMode === 'attach_email') {
        await attachEmailUseCase.execute({
          phone: request.phone ?? '',
          phoneCountryCode: request.phoneCountryCode,
          phoneCountryIso: request.phoneCountryIso,
          email: request.email ?? '',
        });
      } else if (request.linkMode === 'attach_phone') {
        await attachPhoneUseCase.execute({
          email: request.email ?? '',
          phone: request.phone ?? '',
          phoneCountryCode: request.phoneCountryCode,
          phoneCountryIso: request.phoneCountryIso,
        });
      } else {
        await sendOtpUseCase.execute(request);
      }
      return request;
    } catch (error: any) {
      const apiError = error?.response?.data;
      if (apiError?.message) {
        return rejectWithValue(apiError);
      }
      // A client-side timeout (no `response` at all) doesn't mean the OTP wasn't sent — the
      // backend's WhatsApp/SMS dispatch can still complete and deliver it after our request
      // gave up waiting. Say so instead of a flat "Failed", which reads as "nothing happened"
      // when the code is often already on its way.
      if (error?.code === 'ECONNABORTED' || /timeout/i.test(error?.message ?? '')) {
        return rejectWithValue({
          message: "This is taking longer than expected. If you don't receive a code shortly, please try again.",
        });
      }
      return rejectWithValue({ message: 'Failed to send OTP' });
    }
  },
);

export const logoutUser = createAsyncThunk('auth/logoutUser', async (_, { dispatch }) => {
  await unregisterPushNotifications();
  await repo.logout();
  resetPresenceState(dispatch);
  dispatch(clearChatState());
});

export const verifyOtp = createAsyncThunk(
  'auth/verifyOtp',
  async (request: VerifyOtpRequestDto, { dispatch, rejectWithValue }) => {
    try {
      let result: AuthVerifyOtpResult;
      if (request.linkMode === 'attach_email') {
        result = await completeVerifyEmailUseCase.execute({
          email: request.email ?? '',
          otp: request.otp,
        });
      } else if (request.linkMode === 'attach_phone') {
        result = await completeVerifyPhoneUseCase.execute({
          phone: request.phone ?? '',
          otp: request.otp,
          phoneCountryCode: request.phoneCountryCode,
          phoneCountryIso: request.phoneCountryIso,
        });
      } else {
        const deviceToken = request.deviceToken ?? (await getDeviceTokenSilently().catch(() => null));
        result = await verifyOtpUseCase.execute(
          deviceToken ? { ...request, deviceToken } : request,
        );
      }
      if (result.kind === 'authenticated') {
        await repo.storeSession(result.session);
        if (result.session.user?.id) {
          await ensureSocketReadyForUser(result.session.user.id);
          attachPresenceListeners(dispatch).catch(() => undefined);
          registerForPushNotifications().catch(() => undefined);
        }
      }
      return result;
    } catch (error: any) {
      const apiError = error?.response?.data;
      if (apiError?.message) {
        return rejectWithValue(apiError);
      }
      return rejectWithValue({ message: error?.message ?? 'OTP verification failed' });
    }
  },
);

export const signInWithGoogle = createAsyncThunk(
  'auth/signInWithGoogle',
  async (idToken: string, { dispatch, rejectWithValue }) => {
    try {
      const result = await signInWithGoogleUseCase.execute(idToken);
      if (result.kind === 'authenticated') {
        await repo.storeSession(result.session);
        if (result.session.user?.id) {
          await ensureSocketReadyForUser(result.session.user.id);
          attachPresenceListeners(dispatch).catch(() => undefined);
          registerForPushNotifications().catch(() => undefined);
        }
      }
      return result;
    } catch (error: any) {
      const apiError = error?.response?.data;
      if (apiError?.message) {
        return rejectWithValue(apiError);
      }
      return rejectWithValue({ message: error?.message ?? 'Google sign-in failed' });
    }
  },
);

export const signInWithApple = createAsyncThunk(
  'auth/signInWithApple',
  async (request: AppleSignInRequestDto, { dispatch, rejectWithValue }) => {
    try {
      const result = await signInWithAppleUseCase.execute(request);
      if (result.kind === 'authenticated') {
        await repo.storeSession(result.session);
        if (result.session.user?.id) {
          await ensureSocketReadyForUser(result.session.user.id);
          attachPresenceListeners(dispatch).catch(() => undefined);
          registerForPushNotifications().catch(() => undefined);
        }
      }
      return result;
    } catch (error: any) {
      const apiError = error?.response?.data;
      if (apiError?.message) {
        return rejectWithValue(apiError);
      }
      return rejectWithValue({ message: error?.message ?? 'Apple sign-in failed' });
    }
  },
);

export const loadStoredSession = createAsyncThunk('auth/loadStoredSession', async () => {
  const accessToken = await repo.getStoredAccessToken();
  const refreshToken = await repo.getStoredRefreshToken();
  const userJson = await storage.getString(STORAGE_KEYS.USER_DATA);
  let user: User | null = null;
  if (userJson) {
    try {
      const parsed = JSON.parse(userJson) as User & { _id?: string };
      user = {
        ...parsed,
        id: parsed.id ?? parsed._id ?? '',
      };
      if (!user.id) {
        user = null;
      }
    } catch {
      user = null;
    }
  }
  return { accessToken, refreshToken, user };
});

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    continueAsGuest(state) {
      state.isAuthenticated = true;
      state.isGuest = true;
      state.user = null;
      state.authJourney = null;
    },
    logoutSuccess(state) {
      state.isAuthenticated = false;
      state.user = null;
      state.accessToken = null;
      state.refreshToken = null;
      state.isGuest = false;
      state.otpSession = null;
      state.authJourney = null;
    },
    updateAuthUser(state, action: PayloadAction<Partial<User>>) {
      if (state.user) {
        state.user = { ...state.user, ...action.payload };
      }
    },
    setAuthJourney(state, action: PayloadAction<AuthJourneyState | null>) {
      state.authJourney = action.payload;
    },
    clearAuthJourney(state) {
      state.authJourney = null;
    },
  },
  extraReducers: builder => {
    builder
      .addCase(loginUser.pending, state => {
        state.loading = true;
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.loading = false;
        state.accessToken = action.payload.accessToken;
        state.refreshToken = action.payload.refreshToken;
        state.user = action.payload.user;
        state.isAuthenticated = true;
        state.isGuest = false;
        state.otpSession = null;
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.loading = false;
        state.error = action.error.message ?? 'Login failed';
      })
      .addCase(sendOtp.pending, state => {
        state.loading = true;
        state.error = null;
      })
      .addCase(sendOtp.fulfilled, (state, action) => {
        state.loading = false;
        state.otpSession = action.payload;
        const channel = action.payload.channel ?? 'email';
        state.authJourney = mergeAuthJourney(state.authJourney, {
          primaryChannel: channel,
          step:
            state.authJourney?.step === 'link_phone' || state.authJourney?.step === 'link_email'
              ? 'secondary_otp'
              : 'primary_otp',
          email: action.payload.email,
          phone: action.payload.phone,
          phoneCountryCode: action.payload.phoneCountryCode,
          phoneCountryIso: action.payload.phoneCountryIso,
        });
      })
      .addCase(sendOtp.rejected, (state, action) => {
        state.loading = false;
        state.error =
          (action.payload as { message?: string } | undefined)?.message ??
          action.error.message ??
          'Failed to send OTP';
      })
      .addCase(verifyOtp.pending, state => {
        state.loading = true;
        state.error = null;
      })
      .addCase(verifyOtp.fulfilled, (state, action) => {
        state.loading = false;
        state.otpSession = null;

        if (action.payload.kind === 'authenticated') {
          state.accessToken = action.payload.session.accessToken;
          state.refreshToken = action.payload.session.refreshToken;
          state.user = action.payload.session.user;
          state.isAuthenticated = true;
          state.isGuest = false;

          // Email-code login signs straight in, like the web (VerifyEmailOtpPage): a
          // missing phone is asked for later, when posting an ad (MainTabs Create gate),
          // not as a blocking "Enter Phone No." step. Only WhatsApp logins and the
          // attach/complete chains still require both channels here.
          const arg = action.meta.arg;
          const isEmailCodeLogin = (arg.channel ?? 'email') === 'email' && !arg.linkMode;
          const next = isEmailCodeLogin
            ? resolveNextAuthJourneyStepForOAuth(action.payload.session.user)
            : resolveNextAuthJourneyStep(action.payload.session.user);
          if (next) {
            state.authJourney = mergeAuthJourney(state.authJourney, {
              ...next,
              email: action.payload.session.user.email,
              phone: action.payload.session.user.phone,
            });
          } else {
            state.authJourney = null;
          }
          return;
        }

        state.user = action.payload.user;
        state.isAuthenticated = false;
        state.isGuest = false;
        state.authJourney = mergeAuthJourney(state.authJourney, {
          step: action.payload.nextStep === 'phone' ? 'link_phone' : 'link_email',
          email: action.payload.user.email,
          phone: action.payload.user.phone,
          primaryChannel: state.authJourney?.primaryChannel ?? 'whatsapp',
        });
      })
      .addCase(verifyOtp.rejected, (state, action) => {
        state.loading = false;
        state.error =
          (action.payload as { message?: string } | undefined)?.message ??
          action.error.message ??
          'OTP verification failed';
      })
      .addCase(signInWithGoogle.pending, state => {
        state.loading = true;
        state.error = null;
      })
      .addCase(signInWithGoogle.fulfilled, (state, action) => {
        state.loading = false;
        state.otpSession = null;

        if (action.payload.kind === 'authenticated') {
          state.accessToken = action.payload.session.accessToken;
          state.refreshToken = action.payload.session.refreshToken;
          state.user = action.payload.session.user;
          state.isAuthenticated = true;
          state.isGuest = false;

          // Google/Apple sign-in never blocks on mobile verification — only a missing
          // verified email (which shouldn't happen for OAuth) can still gate here. Phone
          // verification is instead enforced later, at the point of posting an ad.
          const next = resolveNextAuthJourneyStepForOAuth(action.payload.session.user);
          if (next) {
            state.authJourney = mergeAuthJourney(state.authJourney, {
              ...next,
              email: action.payload.session.user.email,
              phone: action.payload.session.user.phone,
            });
          } else {
            state.authJourney = null;
          }
          return;
        }

        // Google accounts are pre-verified server-side, so this branch should not occur in
        // practice — handled defensively since signInWithGoogle shares AuthVerifyOtpResult.
        // Never force a phone-link step here either, for the same reason as above.
        state.user = action.payload.user;
        state.isAuthenticated = false;
        state.isGuest = false;
        state.authJourney = mergeAuthJourney(state.authJourney, {
          step: 'link_email',
          email: action.payload.user.email,
          phone: action.payload.user.phone,
          primaryChannel: state.authJourney?.primaryChannel ?? 'whatsapp',
        });
      })
      .addCase(signInWithGoogle.rejected, (state, action) => {
        state.loading = false;
        state.error =
          (action.payload as { message?: string } | undefined)?.message ??
          action.error.message ??
          'Google sign-in failed';
      })
      .addCase(signInWithApple.pending, state => {
        state.loading = true;
        state.error = null;
      })
      .addCase(signInWithApple.fulfilled, (state, action) => {
        state.loading = false;
        state.otpSession = null;

        if (action.payload.kind === 'authenticated') {
          state.accessToken = action.payload.session.accessToken;
          state.refreshToken = action.payload.session.refreshToken;
          state.user = action.payload.session.user;
          state.isAuthenticated = true;
          state.isGuest = false;

          // Google/Apple sign-in never blocks on mobile verification — only a missing
          // verified email (which shouldn't happen for OAuth) can still gate here. Phone
          // verification is instead enforced later, at the point of posting an ad.
          const next = resolveNextAuthJourneyStepForOAuth(action.payload.session.user);
          if (next) {
            state.authJourney = mergeAuthJourney(state.authJourney, {
              ...next,
              email: action.payload.session.user.email,
              phone: action.payload.session.user.phone,
            });
          } else {
            state.authJourney = null;
          }
          return;
        }

        // Apple accounts are pre-verified server-side, so this branch should not occur in
        // practice — handled defensively since signInWithApple shares AuthVerifyOtpResult.
        // Never force a phone-link step here either, for the same reason as above.
        state.user = action.payload.user;
        state.isAuthenticated = false;
        state.isGuest = false;
        state.authJourney = mergeAuthJourney(state.authJourney, {
          step: 'link_email',
          email: action.payload.user.email,
          phone: action.payload.user.phone,
          primaryChannel: state.authJourney?.primaryChannel ?? 'whatsapp',
        });
      })
      .addCase(signInWithApple.rejected, (state, action) => {
        state.loading = false;
        state.error =
          (action.payload as { message?: string } | undefined)?.message ??
          action.error.message ??
          'Apple sign-in failed';
      })
      .addCase(loadStoredSession.fulfilled, (state, action) => {
        state.accessToken = action.payload.accessToken;
        state.refreshToken = action.payload.refreshToken;
        state.user = action.payload.user;
        state.isAuthenticated = Boolean(action.payload.accessToken);

        if (state.isAuthenticated && action.payload.user) {
          // A stored session already has a token, so never bounce a signed-in user back
          // into the phone-link screens on app start (that blocked email / Google users
          // who skipped it). Phone is enforced at post-ad time instead.
          const next = resolveNextAuthJourneyStepForOAuth(action.payload.user);
          state.authJourney = next ? mergeAuthJourney(null, next) : null;
        } else {
          state.authJourney = null;
        }
      })
      .addCase(logoutUser.fulfilled, state => {
        state.isAuthenticated = false;
        state.user = null;
        state.accessToken = null;
        state.refreshToken = null;
        state.isGuest = false;
        state.otpSession = null;
        state.authJourney = null;
      });
  },
});

export const { continueAsGuest, logoutSuccess, updateAuthUser, setAuthJourney, clearAuthJourney } =
  authSlice.actions;
export default authSlice.reducer;
