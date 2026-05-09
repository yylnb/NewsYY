export type SubscriptionStatus = "active" | "paused";

export type TopicPreset = "balanced" | "tech_focus" | "world_focus" | "football_focus";

export type ContentStyle = "brief" | "deep" | "investment" | "football";

export type UserBriefPreferences = {
  topicPreset: TopicPreset;
  includeKeywords: string;
  excludeKeywords: string;
  contentStyle: ContentStyle;
};

export type PublicUser = {
  id: string;
  email: string;
  subscriptionStatus: SubscriptionStatus;
  unsubscribeToken: string;
  preferences: UserBriefPreferences;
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

export type PreferencesResponse =
  | {
      ok: true;
      preferences: UserBriefPreferences;
      user: PublicUser;
    }
  | {
      ok: false;
      message: string;
    };
