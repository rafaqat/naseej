class MappingProposal < ApplicationRecord
  belongs_to :upload
  belongs_to :mapping_rule
end
