import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './user.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepo.findOne({ where: { email, isActive: true } });
  }

  async findById(id: string): Promise<User> {
    const user = await this.userRepo.findOne({ where: { id, isActive: true } });
    if (!user) throw new NotFoundException('Usuário não encontrado.');
    return user;
  }

  async findAll(): Promise<User[]> {
    return this.userRepo.find(); // retorna todos, ativos e inativos
  }

  async createUser(email: string, passwordHash: string, role = 'REGULAR'): Promise<User> {
    const user = this.userRepo.create({ email, passwordHash, role: role as any });
    return this.userRepo.save(user);
  }

  async deactivate(id: string): Promise<void> {
    const result = await this.userRepo.update(id, { isActive: false });
    if (result.affected === 0) throw new NotFoundException('Usuário não encontrado.');
  }

  async reactivate(id: string): Promise<void> {
    const result = await this.userRepo.update(id, { isActive: true });
    if (result.affected === 0) throw new NotFoundException('Usuário não encontrado.');
  }

  async hardDelete(id: string): Promise<void> {
    const result = await this.userRepo.delete(id);
    if (result.affected === 0) throw new NotFoundException('Usuário não encontrado.');
  }
}
