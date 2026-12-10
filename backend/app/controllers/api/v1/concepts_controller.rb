module Api
  module V1
    class ConceptsController < ApplicationController
      LIMIT = 25

      def index
        query = params.require(:q).to_s
        scope = Concept.visible_in(params[:programme_id].presence)
        scope = scope.where(kind: params[:kind]) if params[:kind].present?
        scope = for_class(scope, params[:ifc_class]) if params[:ifc_class].present?
        like = "%#{Concept.sanitize_sql_like(query)}%"
        order = Concept.sanitize_sql_array([ "similarity(concepts.label, ?) DESC", query ])
        concepts = scope.where("concepts.label ILIKE :q OR concepts.uri ILIKE :q OR concepts.label % :raw", q: like, raw: query)
          .order(Arel.sql(order), :uri).limit(LIMIT)
        render json: { concepts: concepts.map { |c| ApiJson.concept(c) } }
      end

      private
        def for_class(scope, ifc_class)
          chain = [ ifc_class, *Concept.standard.where(kind: "class", name: ifc_class).pick(:supertypes) ]
          scope.where("concepts.applicable_classes && ARRAY[?]::varchar[]", chain)
            .or(scope.where(ifc_class: chain))
            .or(scope.where.not(programme_id: nil))
        end
    end
  end
end
