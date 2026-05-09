export type SubscriptionStatus = "active" | "paused";

export type PublicUser = {
  id: string;
  email: string;
  subscriptionStatus: SubscriptionStatus;
  unsubscribeToken: string;
  createdAt: string;
  lastLoginAt: string | null;
};

export type RequestLoginCodeResponse =
  | {
      ok: true;
      message: string;
      debugCode?: string;
    }
  | {
      ok: false;
      message: string;
    };

export type VerifyLoginCodeResponse =
  | {
      ok: true;
      token: string;
      user: PublicUser;
    }
  | {
      ok: false;
      message: string;
    };

export type MeResponse =
  | {
      ok: true;
      user: PublicUser;
    }
  | {
      ok: false;
      message: string;
    };
