import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useService } from "@/Context/ServiceContext";
import toast from "react-hot-toast";
export const useWishlistMutation = () => {
  const { toggleWishlist, setAddFav } = useService();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: toggleWishlist,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wishlist"] });
    },
    onError: () => {
      toast.error("Couldn't update your saved events. Please try again.", {
        id: "wishlist-save-error",
      });
    },
  });

  return { mutation };
};
