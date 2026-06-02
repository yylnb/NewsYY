export type SubscriptionStatus = "active" | "paused";

export type TopicPreset = string;

export type ContentStyle = "brief" | "standard" | "deep" | "investment" | "football";

export type AccountFeedbackType = "liked_source" | "disliked_source" | "bug" | "other";

export type AccountFeedbackSourceKind = "wechat" | "website" | "other";

export type AccountFeedbackInput = {
  feedbackType: AccountFeedbackType;
  sourceKind?: AccountFeedbackSourceKind | null;
  sourceName?: string | null;
  sourceUrl?: string | null;
  message: string;
};

export type AccountFeedbackItem = AccountFeedbackInput & {
  id: string;
  createdAt: string;
};

export type KeywordMapByTopic = Record<string, string[]>;

export type UserBriefPreferences = {
  topicPreset: TopicPreset;
  includeKeywords: string;
  selectedKeywordsByTopic: KeywordMapByTopic;
  customKeywordsByTopic: KeywordMapByTopic;
  excludeKeywords: string;
  contentStyle: ContentStyle;
  scheduledSendTime: string;
  promptAssistEnabled: boolean;
  preferenceSummary: string;
  preferredSources: string;
};

export type PublicUser = {
  id: string;
  email: string;
  displayName: string | null;
  subscriptionStatus: SubscriptionStatus;
  subscriptionActivatedAt: string | null;
  unsubscribeToken: string;
  preferences: UserBriefPreferences;
  hasPassword: boolean;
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

export type PasswordLoginResponse = VerifyLoginCodeResponse;

export type SetPasswordResponse =
  | {
      ok: true;
      user: PublicUser;
      message: string;
    }
  | {
      ok: false;
      message: string;
    };

export type AccountProfileResponse = SetPasswordResponse;

export type AccountFeedbackResponse =
  | {
      ok: true;
      feedback: AccountFeedbackItem;
      message: string;
    }
  | {
      ok: false;
      message: string;
    };

export type RequestEmailChangeCodeResponse =
  | {
      ok: true;
      message: string;
      debugCode?: string;
    }
  | {
      ok: false;
      message: string;
    };

export type ConfirmEmailChangeResponse = SetPasswordResponse;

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

export type PreferenceSuggestionsResponse =
  | {
      ok: true;
      keywords: string[];
      preferenceSummary: string;
    }
  | {
      ok: false;
      message: string;
    };
