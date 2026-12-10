module Api
  module V1
    class ScorecardsController < ApplicationController
      def index
        programme = Programme.find(params[:programme_id])
        cards = Scorecard.joins(:upload).merge(Upload.visible_to(current_user).where(programme: programme))
          .includes(:company, :upload).order(created_at: :desc)
        render json: { scorecards: cards.map { |c| ApiJson.scorecard(c) } }
      end
    end
  end
end
