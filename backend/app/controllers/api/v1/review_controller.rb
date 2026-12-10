module Api
  module V1
    class ReviewController < ApplicationController
      def show
        authorize!(current_user.can_see_review_queue?, "Only engineers, owners and admins see the review queue.")
        render json: { groups: ReviewQueue.call(Programme.find(params.require(:programme_id))) }
      end
    end
  end
end
