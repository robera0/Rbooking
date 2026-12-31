import { takeEarlyEvent } from "../lib/earlyEvent.js";
import { eventRequestPath, withDefaultTicket } from "../lib/eventRequest.js";
import { createContext, useContext } from "react";
import { useService } from "./ServiceContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "./api/api.config";
import { isLost, retryDelay, retryLost, whoIsSignedIn } from "../lib/lostRequest.js";

const ApiContext = createContext();

// Coming back from Telebirr must not ask for all of these again at once, on a
// connection the phone is still waking up. A change asks again by itself.
const FRESH_MS = 5 * 60 * 1000;

export const ApiProvider = ({ children }) => {
  const { commentId } = useService();

  // GET LOGGED USERS
  const fetchLoggedInUser = async () => {
    const res = await api.get(`/api/auth/user`);
    return res.data;
  };

  const {
    data: user, isError: userFailed, error: userFailure, refetch: askUser,
    isLoading: isUserLoading, isFetching: isUserFetching,
  } = useQuery({
    queryFn: fetchLoggedInUser,
    queryKey: ["user"],
    retry: retryLost,
    retryDelay,
    networkMode: "always",
    refetchOnWindowFocus: false,
    refetchOnReconnect: (query) => isLost(query.state.error),
    refetchOnMount: true,
    select: (data) => data?.user || null,
  });

  // A dropped connection says nothing about who is signed in.
  const lost = isLost(userFailure);
  const usererror = userFailed && !(user && lost);
  const userLost = !user && userFailed && lost && !isUserFetching;
  const findUser = () => whoIsSignedIn({ user, error: userFailure, ask: () => askUser({ cancelRefetch: false }) });

  // GET TICKETS

  const fetchTickets = async () => {
    try {
      const res = await api.get(`/api/auth/tickets_home`);
      return res.data;
    } catch (error) {
      throw new Error(error);
    }
  };

  const {
    data: tickets,
    isLoading: ticketLoading,
    isError: ticketIsError,
    error: ticketsError,
  } = useQuery({
    queryKey: ["tickets"],
    queryFn: fetchTickets,
    staleTime: FRESH_MS,
    enabled: !!user,
  });

  //GET NOTIFICATION

  const fetchNotifications = async () => {
    try {
      const res = await api.get(`/api/auth/notifications`);
      return res.data;
    } catch (error) {
      throw new Error(error);
    }
  };

  const {
    data: notifications,
    isLoading: notificationLoading,
    isError: notificationIsError,
    error: notificationError,
  } = useQuery({
    queryKey: ["notification"],
    queryFn: fetchNotifications,
    staleTime: FRESH_MS,
    enabled: !!user,
  });

  // READ NOTIFICATION
  const queryClient = useQueryClient();

  const patchReadNotification = async (notId) => {
    try {
      const res = await api.patch(
        `/api/auth/notifications/read`,
        { notId }
      );
      return res.data;
    } catch (error) {
      console.error("Failed to fetch event ticket:", error);
      throw new Error(error);
    }
  };

  const { mutate: readNotification } = useMutation({
    mutationFn: patchReadNotification,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notification"] });
    },
    onError: (error) => {
      console.error(
        "Failed to mark read:",
        error.response?.data || error.message,
      );
    },
  });
  // GET COMMENT
  const get_comment = async ({ queryKey }) => {
    try {
      const [, commentId] = queryKey;
      const res = await api.get(`/api/events/${commentId}/comments`);
      return res.data;
    } catch (error) {
      throw new Error(error);
    }
  };

  const {
    data: comments,
    isLoading: commentsIsLoading,
    isError: commentError,
  } = useQuery({
    queryKey: ["comment", commentId],
    queryFn: get_comment,
    enabled: !!commentId,
    retry: 1,
  });

  //POST COMMENT
  const sendComment = async ({ text, rating }, eventId) => {
    try {
      const res = await api.post(
        `/api/auth/events/${eventId}/comments`,
        { text, rating }
      );
      return res.data;
    } catch (error) {
      console.error("Failed to fetch event ticket:", error);
      throw error;
    }
  };

  const useComment = () => {
    const queryClient = useQueryClient();

    return useMutation({
      mutationFn: ({ text, rating, eventId }) => sendComment({ text, rating }, eventId),

      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: ["comment"],
        });
      },

      onError: (error) => {
        console.error(
          "Failed to post comment:",
          error.response?.data || error.message,
        );
      },
    });
  };
  //LIKE COMMENT

  const likeComment = async (commentId) => {
    try {
      const res = await api.post(
        `/api/auth/comments/${commentId}/like`,
        { commentId }
      );
      return res.data;
    } catch (error) {
      console.error("Failed to fetch comment :", error);
      throw error;
    }
  };

  const addLikeComment = () => {
    const queryClient = useQueryClient();

    return useMutation({
      mutationFn: sendComment,

      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: ["likeComments"],
        });
      },

      onError: (error) => {
        console.error(
          "Failed to like comment:",
          error.response?.data || error.message,
        );
      },
    });
  };
  // GET TICKETS BY ID
  const fetchTicketById = async (ticketId) => {
    const res = await api.get(`/api/auth/tickets_home/${ticketId}`);
    return res.data;
  };

  const fetchEventById = async (eventid, ticketId) => {
    try {
      const path = eventRequestPath(eventid, ticketId);
      const early = await takeEarlyEvent(path);
      if (early?.event) return withDefaultTicket(early);
      const res = await api.get(path);
      return withDefaultTicket(res.data);
    } catch (error) {
      console.error("Failed to fetch event ticket:", error);
      throw error;
    }
  };
  // GET WISHLIST
  const fetchWishlist = async () => {
    try {
      const res = await api.get(`/api/auth/wishlist`);
      return res.data;
    } catch (error) {
      throw new Error(error);
    }
  };
  const {
    data: wishlist,
    isLoading: wishlistLoading,
    isError: wishlistIsError,
    error: wishlistError,
  } = useQuery({
    queryKey: ["wishlist"],
    queryFn: fetchWishlist,
    staleTime: FRESH_MS,
    enabled: !!user,
    retry: 1,
  });

  // GET USERPROFILE
  const fetchUser = async () => {
    try {
      const response = await api.get(`/api/auth/profile`);
      return response.data;
    } catch (error) {
      throw new Error(error);
    }
  };
  const {
    data: userProfile,
    isLoading: userIsLoading,
    isError: userIsError,
    error: userError,
  } = useQuery({
    queryKey: ["userProfile"],
    queryFn: fetchUser,
    staleTime: FRESH_MS,
    retry: 1,
    enabled: !!user,
  });

  // GET ADMIN SETTINGS
  const fetchAdminSettings = async () => {
    try {
      const response = await api.get(`/api/auth/admin/settings`);
      return response.data; // Now returns { settings, availablePaymentMethods }
    } catch (error) {
      throw new Error(error);
    }
  };

  const {
    data: adminSettingsData,
    isLoading: adminSettingsLoading,
  } = useQuery({
    queryKey: ["adminSettings"],
    queryFn: fetchAdminSettings,
    retry: 1,
    enabled: !!user && user.role === "admin",
  });
  
  const adminSettings = adminSettingsData?.settings;
  const availablePaymentMethods = adminSettingsData?.paymentMethods || [];

  return (
    <ApiContext.Provider
      value={{
        user,
        usererror,
        userLost,
        findUser,
        isUserLoading,
        isUserFetching,
        tickets,
        ticketLoading,
        ticketsError,
        ticketIsError,
        notifications,
        notificationIsError,
        notificationError,
        readNotification,
        get_comment,
        comments,
        commentsIsLoading,
        commentError,
        useComment,
        likeComment,
        addLikeComment,
        wishlist,
        wishlistError,
        wishlistLoading,
        wishlistIsError,
        userProfile,
        userIsLoading,
        userIsError,
        userError,
        fetchEventById,
        fetchTicketById,
        fetchLoggedInUser,
        fetchUser,
        adminSettings,
        adminSettingsLoading,
        availablePaymentMethods,
      }}
    >
      {children}
    </ApiContext.Provider>
  );
};

export const eventService = () => useContext(ApiContext);
