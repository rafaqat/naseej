class Scorecard < ApplicationRecord
  belongs_to :upload
  belongs_to :company
end
