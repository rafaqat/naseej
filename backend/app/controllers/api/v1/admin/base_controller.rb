module Api
  module V1
    module Admin
      # Programme, company and user management (SPEC §3: admin role only).
      class BaseController < ApplicationController
        before_action { authorize!(current_user.admin?, "Only admins manage programmes, companies and users.") }
      end
    end
  end
end
