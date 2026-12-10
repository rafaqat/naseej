Rails.application.routes.draw do
  get "up" => "rails/health#show", as: :rails_health_check

  namespace :api do
    namespace :v1 do
      resource :session, only: %i[show create destroy]
      resources :programmes, only: %i[index show] do
        resources :uploads, only: %i[index create]
        resources :scorecards, only: :index
        resources :rule_sets, only: %i[index create] do
          post :draft, on: :collection
        end
      end
      resources :uploads, only: :show do
        resource :file, only: :show, controller: "upload_files"
        resources :elements, only: :index
        resources :check_results, only: :index
      end
      resources :check_results, only: [] do
        get :bcf, on: :member
      end
      resources :elements, only: :show
      get "review", to: "review#show"
      resources :mapping_rules, only: %i[index update] do
        post :bulk_approve, on: :collection
        member do
          post :approve
          post :reject
          post :promote
        end
      end
      resources :concepts, only: :index

      namespace :admin do
        resources :programmes, only: %i[index create update]
        resources :companies, only: %i[index create update]
        resources :users, only: %i[index create update destroy]
      end
    end
  end
end
